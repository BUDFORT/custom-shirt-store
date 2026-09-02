import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { designAssetStorage } from "../../designs/storage/index.ts";
import { buildSourceArtifactClaims } from "../../production-artifacts/claims.ts";
import { productionArtifactMode } from "../../production-artifacts/config.ts";
import { createProductionArtifactService } from "../../production-artifacts/service.ts";
import { paidAssetReferences } from "../../production-artifacts/references.ts";
import {
  hashAuthorizedCheckoutSnapshot,
  parseAuthorizedCheckoutSnapshot,
  type AuthorizedCheckoutSnapshot,
} from "./checkout-intent.ts";
import {
  markOrderCreated as markCheckoutIntentOrderCreated,
  markPaymentReceived as markCheckoutIntentPaymentReceived,
  markReviewRequired as markCheckoutIntentReviewRequired,
} from "./checkout-intent-transitions.ts";
import { StripePaymentError } from "./errors.ts";
import type { VerifiedCheckoutFacts, WebhookResult } from "./webhook-types.ts";
import { createInventoryTransaction } from "../../inventory/ledger.ts";
import { createCustomerEmailOutbox } from "../../customer-email/outbox.ts";

type ReviewReason =
  | "INTENT_NOT_FOUND"
  | "SNAPSHOT_MISMATCH"
  | "AMOUNT_MISMATCH"
  | "INVENTORY_INSUFFICIENT"
  | "VARIANT_MISSING"
  | "DESIGN_UNAVAILABLE"
  | "ARTWORK_UNAVAILABLE"
  | "ORDER_WRITE_FAILED"
  | "MANUAL_REVIEW";
const asJson = (value: unknown) => value as Prisma.InputJsonValue;
const safeDetails = (
  reason: ReviewReason,
  extra: Record<string, unknown> = {},
) => asJson({ reason, ...extra });
const reconciliationStage = (stage: string, details: Record<string, unknown>) =>
  console.info(
    JSON.stringify({ eventName: "stripe_reconciliation", stage, ...details }),
  );
const stripeLogIdentity = (input: VerifiedCheckoutFacts) => ({
  stripeEventId: input.stripeEventId ?? null,
  stripeCheckoutSessionId: input.stripeCheckoutSessionId,
});
const orderNumber = (now: Date) =>
  `TF-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
const guestAccessToken = () => randomBytes(32).toString("base64url");
const tokenDigest = (token: string) => createHash("sha256").update(token).digest("hex");
const siteUrl = () => (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const guestAccessExpiry = (now: Date) => {
  const days = Number(process.env.GUEST_ORDER_ACCESS_TTL_DAYS ?? "90");
  return new Date(now.getTime() + (Number.isInteger(days) && days > 0 ? days : 90) * 86_400_000);
};
function compare(
  snapshot: AuthorizedCheckoutSnapshot,
  snapshotHash: string,
  input: VerifiedCheckoutFacts,
): ReviewReason | null {
  if (
    hashAuthorizedCheckoutSnapshot(snapshot) !== snapshotHash ||
    input.snapshotHash !== snapshotHash
  )
    return "SNAPSHOT_MISMATCH";
  if (
    input.currency !== snapshot.currency ||
    input.merchandiseSubtotalCents !== snapshot.merchandiseSubtotalCents ||
    input.subtotalCents !== snapshot.merchandiseSubtotalCents ||
    snapshot.merchandiseSubtotalCents -
      input.discountCents +
      input.shippingCents +
      input.taxCents !==
      input.totalCents
  )
    return "AMOUNT_MISMATCH";
  return null;
}
class InventoryConflict extends Error {}
type PrismaConflict = {
  code?: unknown;
  meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
};
const conflictCode = (error: unknown) => {
  const value = error as PrismaConflict;
  return typeof value?.code === "string"
    ? value.code
    : typeof value?.meta?.driverAdapterError?.cause?.originalCode === "string"
      ? value.meta.driverAdapterError.cause.originalCode
      : null;
};
const retryableConflict = (error: unknown) =>
  ["P2002", "P2034", "40001", "40P01"].includes(conflictCode(error) ?? "");
const pause = (attempt: number) =>
  new Promise<void>((resolve) =>
    setTimeout(resolve, 10 * (attempt + 1) + Math.floor(Math.random() * 10)),
  );

// Two signed int32 values provide a stable, transaction-scoped advisory-lock
// identity without exposing provider/browser input as SQL. A hash collision
// would serialize unrelated payments briefly, but can never merge their data.
function reconciliationLockKeys(paymentIntentId: string) {
  const digest = createHash("sha256")
    .update(`stripe-payment:${paymentIntentId}`)
    .digest();
  return [digest.readInt32BE(0), digest.readInt32BE(4)] as const;
}

async function acquireReconciliationLock(
  tx: Prisma.TransactionClient,
  paymentIntentId: string,
) {
  const [key1, key2] = reconciliationLockKeys(paymentIntentId);
  // executeRaw intentionally discards PostgreSQL's void return value.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key1}, ${key2})`;
}

export function createPaymentReconciliationService(database: PrismaClient) {
  async function receive(input: VerifiedCheckoutFacts) {
    try {
      return await database.$transaction(
        async (tx) => {
          await acquireReconciliationLock(tx, input.stripePaymentIntentId);
          let intent = input.checkoutIntentId
            ? await tx.checkoutIntent.findUnique({
                where: { id: input.checkoutIntentId },
              })
            : null;
          if (!intent)
            intent = await tx.checkoutIntent.findUnique({
              where: { stripeCheckoutSessionId: input.stripeCheckoutSessionId },
            });
          if (!intent) {
            throw new StripePaymentError(
              "INVALID_REQUEST",
              "Verified payment has no authorized checkout.",
              400,
            );
          } else
            reconciliationStage("CHECKOUT_INTENT_FOUND", {
              ...stripeLogIdentity(input),
              checkoutIntentId: intent.id,
              checkoutIntentStatus: intent.status,
              snapshotVersion: intent.snapshotVersion,
            });
          if (!intent.stripeCheckoutSessionId)
            intent = await tx.checkoutIntent.update({
              where: { id: intent.id },
              data: { stripeCheckoutSessionId: input.stripeCheckoutSessionId },
            });
          const snapshot = parseAuthorizedCheckoutSnapshot(intent.snapshot);
          reconciliationStage("SNAPSHOT_PARSE_DONE", {
            ...stripeLogIdentity(input),
            checkoutIntentId: intent.id,
            snapshotVersion: intent.snapshotVersion,
          });
          const snapshotHash = hashAuthorizedCheckoutSnapshot(snapshot);
          const reason = compare(snapshot, intent.snapshotHash, input);
          reconciliationStage("SNAPSHOT_HASH_DONE", {
            ...stripeLogIdentity(input),
            checkoutIntentId: intent.id,
            hashMatches: snapshotHash === intent.snapshotHash,
          });
          if (!reason)
            reconciliationStage("STRIPE_FACTS_VERIFIED", {
              ...stripeLogIdentity(input),
              checkoutIntentId: intent.id,
            });
          const byIntent = await tx.paymentRecord.findUnique({
              where: { checkoutIntentId: intent.id },
            }),
            byPayment = await tx.paymentRecord.findUnique({
              where: { stripePaymentIntentId: input.stripePaymentIntentId },
            });
          let payment = byIntent ?? byPayment;
          if (payment && payment.checkoutIntentId !== intent.id)
            throw new StripePaymentError(
              "DATABASE_UNAVAILABLE",
              "Verified payment identity conflicts with an existing record.",
              503,
            );
          if (!payment)
            payment = await tx.paymentRecord.create({
              data: {
                checkoutIntentId: intent.id,
                status: reason ? "REVIEW_REQUIRED" : "RECEIVED",
                stripePaymentIntentId: input.stripePaymentIntentId,
                currency: input.currency,
                amountPaidCents: input.totalCents,
                customerEmail: input.customer.email,
                customerName: input.customer.name,
                paidAt: input.paidAt,
                verifiedAt: new Date(),
                ...(reason
                  ? { reviewReason: reason, reviewDetails: safeDetails(reason) }
                  : {}),
              },
            });
          if (input.stripeEventId)
            await tx.paymentEvent.upsert({
              where: { stripeEventId: input.stripeEventId },
              create: {
                stripeEventId: input.stripeEventId,
                stripeCheckoutSessionId: input.stripeCheckoutSessionId,
                eventType: input.eventType,
                checkoutIntentId: intent.id,
                paymentRecordId: payment.id,
                outcome: "RECEIVED",
                providerCreatedAt: input.providerCreatedAt,
              },
              update: {
                checkoutIntentId: intent.id,
                paymentRecordId: payment.id,
              },
            });
          reconciliationStage("PAYMENT_RECORD_DONE", {
            ...stripeLogIdentity(input),
            checkoutIntentId: intent.id,
            paymentRecordId: payment.id,
            paymentStatus: payment.status,
          });
          if (reason) await markCheckoutIntentReviewRequired(tx, intent.id);
          else if (intent.status !== "ORDER_CREATED")
            await markCheckoutIntentPaymentReceived(tx, intent.id);
          return { payment };
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (retryableConflict(error)) throw error;
      if (error instanceof StripePaymentError) throw error;
      throw new StripePaymentError(
        "DATABASE_UNAVAILABLE",
        "Verified payment could not be recorded. Stripe will retry.",
        503,
      );
    }
  }
  async function markReview(
    paymentId: string,
    reason: ReviewReason,
    details: Record<string, unknown> = {},
  ) {
    await database.$transaction(async (tx) => {
      const payment = await tx.paymentRecord.findUnique({
        where: { id: paymentId },
        select: { checkoutIntentId: true, status: true },
      });
      if (!payment || !["RECEIVED", "REVIEW_REQUIRED"].includes(payment.status))
        return;
      await tx.paymentRecord.update({
        where: { id: paymentId },
        data: {
          status: "REVIEW_REQUIRED",
          reviewReason: reason,
          reviewDetails: safeDetails(reason, details),
          version: { increment: 1 },
        },
      });
      await markCheckoutIntentReviewRequired(tx, payment.checkoutIntentId);
    });
  }
  async function markReviewInTransaction(
    tx: Prisma.TransactionClient,
    paymentId: string,
    checkoutIntentId: string,
    reason: ReviewReason,
    details: Record<string, unknown> = {},
  ) {
    await tx.paymentRecord.update({
      where: { id: paymentId },
      data: {
        status: "REVIEW_REQUIRED",
        reviewReason: reason,
        reviewDetails: safeDetails(reason, details),
      },
    });
    await markCheckoutIntentReviewRequired(tx, checkoutIntentId);
  }
  async function fulfill(
    receipt: Awaited<ReturnType<typeof receive>>,
    input: VerifiedCheckoutFacts,
  ): Promise<WebhookResult> {
    if (receipt.payment.status === "ORDER_CREATED") {
      const order = await database.order.findUnique({
        where: { paymentRecordId: receipt.payment.id },
        select: { id: true, orderNumber: true },
      });
      if (!order)
        throw new StripePaymentError(
          "DATABASE_UNAVAILABLE",
          "Payment reconciliation is incomplete and will be retried.",
          503,
        );
      return {
        status: "duplicate",
        paymentRecordId: receipt.payment.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
      };
    }
    if (receipt.payment.status === "REVIEW_REQUIRED")
      return { status: "review_required", paymentRecordId: receipt.payment.id };
    try {
      return await database.$transaction(
        async (tx) => {
          await acquireReconciliationLock(tx, input.stripePaymentIntentId);
          const payment = await tx.paymentRecord.findUniqueOrThrow({
            where: { id: receipt.payment.id },
            include: { order: true, checkoutIntent: true },
          });
          if (payment.order)
            return {
              status: "duplicate" as const,
              paymentRecordId: payment.id,
              orderId: payment.order.id,
              orderNumber: payment.order.orderNumber,
            };
          if (payment.status !== "RECEIVED")
            return {
              status: "review_required" as const,
              paymentRecordId: payment.id,
            };
          const snapshot = parseAuthorizedCheckoutSnapshot(
            payment.checkoutIntent.snapshot,
          );
          if (
            hashAuthorizedCheckoutSnapshot(snapshot) !==
            payment.checkoutIntent.snapshotHash
          ) {
            await markReviewInTransaction(
              tx,
              payment.id,
              payment.checkoutIntentId,
              "SNAPSHOT_MISMATCH",
            );
            return {
              status: "review_required" as const,
              paymentRecordId: payment.id,
            };
          }
          const grouped = new Map<string, number>();
          for (const line of snapshot.lines)
            grouped.set(
              line.productVariantId,
              (grouped.get(line.productVariantId) ?? 0) + line.quantity,
            );
          const variants = await tx.productVariant.findMany({
              where: { id: { in: [...grouped.keys()] } },
              select: {
                id: true,
                productId: true,
                inventory: { select: { quantity: true } },
              },
            }),
            byId = new Map(variants.map((variant) => [variant.id, variant]));
          if ([...grouped.keys()].some((id) => !byId.has(id))) {
            await markReviewInTransaction(
              tx,
              payment.id,
              payment.checkoutIntentId,
              "VARIANT_MISSING",
            );
            return {
              status: "review_required" as const,
              paymentRecordId: payment.id,
            };
          }
          for (const line of snapshot.lines)
            if (byId.get(line.productVariantId)?.productId !== line.productId) {
              await markReviewInTransaction(
                tx,
                payment.id,
                payment.checkoutIntentId,
                "SNAPSHOT_MISMATCH",
              );
              return {
                status: "review_required" as const,
                paymentRecordId: payment.id,
              };
            }
          const custom = snapshot.lines.filter((line) => line.designId);
          if (custom.length) {
            const designs = await tx.design.findMany({
                where: { id: { in: custom.map((line) => line.designId!) } },
                select: {
                  id: true,
                  productId: true,
                  productVariantId: true,
                  designHash: true,
                  status: true,
                },
              }),
              designMap = new Map(designs.map((design) => [design.id, design]));
            for (const line of custom) {
              const design = designMap.get(line.designId!),
                expected = line.designSnapshot;
              if (
                !design ||
                !expected ||
                design.productId !== line.productId ||
                design.productVariantId !== line.productVariantId ||
                design.designHash !== expected.designHash ||
                (design.status !== "READY" && design.status !== "LOCKED")
              ) {
                await markReviewInTransaction(
                  tx,
                  payment.id,
                  payment.checkoutIntentId,
                  "DESIGN_UNAVAILABLE",
                  { designId: line.designId },
                );
                return {
                  status: "review_required" as const,
                  paymentRecordId: payment.id,
                };
              }
              const assets = await tx.uploadedAsset.findMany({
                  where: {
                    id: { in: expected.assets.map((asset) => asset.id) },
                    status: "READY",
                  },
                  select: { id: true, sha256: true },
                }),
                assetMap = new Map(
                  assets.map((asset) => [asset.id, asset.sha256]),
                );
              if (
                expected.assets.some(
                  (asset) => assetMap.get(asset.id) !== asset.sha256,
                )
              ) {
                await markReviewInTransaction(
                  tx,
                  payment.id,
                  payment.checkoutIntentId,
                  "ARTWORK_UNAVAILABLE",
                  { designId: line.designId },
                );
                return {
                  status: "review_required" as const,
                  paymentRecordId: payment.id,
                };
              }
            }
          }
          const guestToken = snapshot.customerId ? null : guestAccessToken();
          const shipping = await tx.address.create({
              data: input.shippingAddress,
            }),
            billing = await tx.address.create({ data: input.billingAddress }),
            created = await tx.order.create({
              data: {
                paymentRecordId: payment.id,
                orderNumber: orderNumber(payment.paidAt),
                customerId: snapshot.customerId ?? undefined,
                email: input.customer.email,
                customerName: input.customer.name,
                customerPhone: input.customer.phone,
                status: "PAID",
                currency: snapshot.currency,
                subtotalCents: snapshot.merchandiseSubtotalCents,
                discountCents: input.discountCents,
                shippingCents: input.shippingCents,
                shippingPolicyVersion: "stripe-checkout",
                taxCents: input.taxCents,
                totalCents: input.totalCents,
                shippingServiceId: input.shippingOption?.id ?? undefined,
                shippingServiceName: input.shippingOption?.name ?? undefined,
                merchandiseSubtotalAfterDiscountCents:
                  snapshot.merchandiseSubtotalCents - input.discountCents,
                shippingDestinationCountryCode:
                  input.shippingAddress.countryCode,
                shippingDestinationRegion: input.shippingAddress.region,
                shippingAddressId: shipping.id,
                billingAddressId: billing.id,
                placedAt: payment.paidAt,
                stripeCheckoutSessionId:
                  payment.checkoutIntent.stripeCheckoutSessionId,
                stripePaymentIntentId: payment.stripePaymentIntentId,
                ...(guestToken ? { guestAccessTokenDigest: tokenDigest(guestToken), guestAccessExpiresAt: guestAccessExpiry(payment.paidAt) } : {}),
              },
              select: { id: true, orderNumber: true },
            });
          const artifactMode = productionArtifactMode();
          for (const line of snapshot.lines) {
            const orderItemId = randomUUID();
            const updated = await tx.inventory.updateMany({
              where: {
                productVariantId: line.productVariantId,
                quantity: { gte: line.quantity },
              },
              data: { quantity: { decrement: line.quantity } },
            });
            if (updated.count !== 1) throw new InventoryConflict();
            const balance = await tx.inventory.findUniqueOrThrow({
              where: { productVariantId: line.productVariantId },
              select: { quantity: true },
            });
            await createInventoryTransaction(tx, {
              productVariantId: line.productVariantId,
              type: "SALE",
              quantityDelta: -line.quantity,
              balanceAfter: balance.quantity,
              sourceType: "ORDER_ITEM",
              sourceId: orderItemId,
              reason: "Paid order sale",
              correlationId: payment.id,
            });
            await tx.orderItem.create({
              data: {
                id: orderItemId,
                orderId: created.id,
                productId: line.productId,
                productVariantId: line.productVariantId,
                ...(line.designId
                  ? {
                      designId: line.designId,
                      designVersion: line.designSnapshot!.version,
                      designSnapshot: asJson(line.designSnapshot),
                    }
                  : {}),
                skuSnapshot: line.skuSnapshot,
                productNameSnapshot: line.productNameSnapshot,
                variantDescriptionSnapshot: line.variantDescriptionSnapshot,
                commercialSnapshot: asJson(
                  line.commercialSnapshot ?? {
                    options: [],
                    permittedPrintAreaKeys: [],
                    selectedPrintAreaKeys: [],
                    basePriceCents: line.unitPriceCents,
                    printAreaCharges: [],
                  },
                ),
                unitPriceCents: line.unitPriceCents,
                quantity: line.quantity,
                lineTotalCents: line.unitPriceCents * line.quantity,
              },
            });
            if (line.designId) {
              const references = paidAssetReferences(line);
              if (references.length)
                await tx.orderItemAssetReference.createMany({
                  data: references.map((reference) => ({
                    orderItemId,
                    ...reference,
                  })),
                  skipDuplicates: true,
                });
            }
            if (artifactMode !== "disabled") {
              const claims = buildSourceArtifactClaims(
                created.id,
                orderItemId,
                line,
              );
              if (claims.length)
                await tx.productionArtifact.createMany({
                  data: claims,
                  skipDuplicates: true,
                });
            }
          }
          const accessUrl = snapshot.customerId
            ? `${siteUrl()}/account/orders/${created.id}`
            : `${siteUrl()}/orders/guest/${created.id}?token=${encodeURIComponent(guestToken!)}`;
          await tx.customerNotificationOutbox.create({
            data: {
              orderId: created.id,
              type: "ORDER_CONFIRMED",
              orderVersion: 1,
              recipientEmail: input.customer.email,
              payload: asJson({
                kind: "ORDER_CONFIRMED",
                order: {
                  orderNumber: created.orderNumber,
                  customerName: input.customer.name ?? null,
                  accessUrl,
                  currency: snapshot.currency,
                  totalCents: input.totalCents,
                  // Future Studio-owned item mockup snapshots fit here without
                  // giving email access to private artwork storage.
                  items: snapshot.lines.map((line) => ({ productName: line.productNameSnapshot, variantDescription: line.variantDescriptionSnapshot, quantity: line.quantity })),
                },
              }),
            },
          });
          const designIds = custom.map((line) => line.designId!);
          if (designIds.length)
            await tx.design.updateMany({
              where: { id: { in: designIds }, status: "READY" },
              data: { status: "LOCKED", lockedAt: payment.paidAt },
            });
          await tx.paymentRecord.update({
            where: { id: payment.id },
            data: {
              status: "ORDER_CREATED",
              reviewReason: null,
              reviewDetails: asJson({}),
              version: { increment: 1 },
            },
          });
          await markCheckoutIntentOrderCreated(tx, payment.checkoutIntentId);
          if (input.stripeEventId)
            await tx.paymentEvent.update({
              where: { stripeEventId: input.stripeEventId },
              data: {
                orderId: created.id,
                outcome: "PROCESSED",
                processedAt: new Date(),
              },
            });
          return {
            status: "processed" as const,
            paymentRecordId: payment.id,
            orderId: created.id,
            orderNumber: created.orderNumber,
          };
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (error instanceof InventoryConflict) {
        await markReview(receipt.payment.id, "INVENTORY_INSUFFICIENT");
        return {
          status: "review_required",
          paymentRecordId: receipt.payment.id,
        };
      }
      if (retryableConflict(error)) throw error;
      if (error instanceof StripePaymentError) throw error;
      throw new StripePaymentError(
        "DATABASE_UNAVAILABLE",
        "Order reconciliation could not be completed. Stripe will retry.",
        503,
      );
    }
  }
  async function committedResult(
    input: VerifiedCheckoutFacts,
  ): Promise<WebhookResult | null> {
    const payment = await database.paymentRecord.findUnique({
      where: { stripePaymentIntentId: input.stripePaymentIntentId },
      include: { order: { select: { id: true, orderNumber: true } } },
    });
    if (payment?.status !== "ORDER_CREATED" || !payment.order) return null;
    return {
      status: "duplicate",
      paymentRecordId: payment.id,
      orderId: payment.order.id,
      orderNumber: payment.order.orderNumber,
    };
  }
  async function materializeAfterCommit(orderId: string) {
    if (productionArtifactMode() === "disabled") return;
    try {
      await createProductionArtifactService(
        database,
        designAssetStorage(),
      ).materializeOrder(orderId);
    } catch {
      await database.productionArtifact
        .updateMany({
          where: { orderItem: { orderId }, status: "PENDING" },
          data: {
            status: "RETRYABLE_FAILURE",
            lastFailureCode: "STORAGE_UNAVAILABLE",
          },
        })
        .catch(() => undefined);
      console.info(
        JSON.stringify({
          eventName: "production_artifact.materialization",
          orderId,
          stateTransition: "PENDING->RETRYABLE_FAILURE",
          failureCode: "STORAGE_UNAVAILABLE",
        }),
      );
    }
  }
  async function deliverEmailAfterCommit() {
    try {
      await createCustomerEmailOutbox(database).deliverBatch(25);
    } catch (error) {
      // Email configuration/outage is deliberately outside payment reconciliation.
      console.error(JSON.stringify({ eventName: "customer_email.dispatch_unavailable", errorMessage: error instanceof Error ? error.message : undefined }));
    }
  }
  return {
    async processVerifiedPayment(input: VerifiedCheckoutFacts) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const receipt = await receive(input),
            result = await fulfill(receipt, input);
          if (result.status === "processed") {
            reconciliationStage("INVENTORY_DONE", {
              ...stripeLogIdentity(input),
              paymentRecordId: result.paymentRecordId,
            });
            reconciliationStage("ORDER_CREATE_DONE", {
              ...stripeLogIdentity(input),
              paymentRecordId: result.paymentRecordId,
              orderId: result.orderId,
            });
            reconciliationStage("ORDER_ITEMS_DONE", {
              ...stripeLogIdentity(input),
              paymentRecordId: result.paymentRecordId,
              orderId: result.orderId,
            });
          }
          if (
            (result.status === "processed" || result.status === "duplicate") &&
            result.orderId
          )
            await materializeAfterCommit(result.orderId);
          if (result.status === "processed" || result.status === "duplicate")
            await deliverEmailAfterCommit();
          return result;
        } catch (error) {
          if (retryableConflict(error)) {
            console.info(
              JSON.stringify({
                eventName: "payment_reconciliation.retry",
                attempt: attempt + 1,
                code: conflictCode(error),
              }),
            );
            const existing = await committedResult(input);
            if (existing) return existing;
            if (attempt < 4) {
              await pause(attempt);
              continue;
            }
          }
          if (
            error instanceof StripePaymentError &&
            error.code === "DATABASE_UNAVAILABLE" &&
            attempt < 2
          ) {
            await pause(attempt);
            continue;
          }
          throw error;
        }
      }
      const existing = await committedResult(input);
      if (existing) return existing;
      throw new StripePaymentError(
        "DATABASE_UNAVAILABLE",
        "Order reconciliation could not be completed. Stripe will retry.",
        503,
      );
    },
  };
}
