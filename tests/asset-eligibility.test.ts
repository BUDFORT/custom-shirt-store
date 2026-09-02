import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { createAssetEligibilityService } from "../lib/designs/eligibility.ts";
import { assetLifecycleConfig } from "../lib/designs/lifecycle-config.ts";
import { semanticPurchaseFingerprint } from "../lib/payments/stripe/checkout-intent.ts";

const now = new Date("2026-08-08T12:00:00.000Z");
const config = (legacy = false) => assetLifecycleConfig({ ASSET_RECONCILIATION: "dry_run", ASSET_CLEANUP: "disabled", ASSET_PENDING_SAFETY_GRACE_HOURS: "1", ASSET_READY_UNUSED_GRACE_DAYS: "60", ASSET_PAID_SOURCE_RETENTION_DAYS: "30", ASSET_LEGACY_ADMIN_DEPENDENCY: legacy ? "blocked" : "cutover" });
const checkoutSnapshot = (assetId: string) => ({ schemaVersion: 1, customer: { email: "a@example.com", firstName: "A", lastName: "B" }, shippingAddress: { recipient: "A", line1: "1 Main", city: "NY", region: "NY", postalCode: "10001", countryCode: "US" }, billingAddress: { recipient: "A", line1: "1 Main", city: "NY", region: "NY", postalCode: "10001", countryCode: "US" }, items: [{ lineKey: "x", productId: "product", variantId: "variant", designId: "design", sku: "SKU", productName: "Tee", variantDescription: "Black / M", quantity: 1, unitPriceCents: 1000, lineTotalCents: 1000, designSnapshot: { designId: "design", version: 1, designHash: "hash", printSchemaVersion: 1, configuration: { schemaVersion: 1, printSchemaVersion: 1, views: { front: { printArea: { id: "front", widthUnits: 3000, heightUnits: 3000 }, layers: [] }, back: { printArea: { id: "back", widthUnits: 3000, heightUnits: 3000 }, layers: [] } } }, assets: [{ id: assetId, fileName: "a.png", contentType: "image/png", sha256: "a".repeat(64) }] } }], pricing: { currency: "USD", subtotalCents: 1000, discountCents: 0, shippingCents: 0, taxCents: 0, totalCents: 1000, shippingServiceId: "standard" }, validatedAt: now.toISOString() });

function authorizedCheckoutSnapshot(assetId: string) { const line = { lineIdentity: "[\"line\",\"variant\",\"design\"]", lineId: "line", productId: "product", productVariantId: "variant", designId: "design", quantity: 1, unitPriceCents: 1000, skuSnapshot: "SKU", productNameSnapshot: "Tee", variantDescriptionSnapshot: "Black / M", commercialSnapshot: { options: [], permittedPrintAreaKeys: [], selectedPrintAreaKeys: [], basePriceCents: 1000 }, designSnapshot: { designId: "design", version: 1, designHash: "hash", printSchemaVersion: 1, configuration: { schemaVersion: 1, printSchemaVersion: 1, views: {} }, assets: [{ id: assetId, fileName: "a.png", contentType: "image/png", sha256: "a".repeat(64) }] } }; return { cartId: "cart", cartRevision: 1, customerId: null, currency: "USD", merchandiseSubtotalCents: 1000, lines: [line], purchaseFingerprint: semanticPurchaseFingerprint([line]), authorizedAt: now.toISOString() }; }

function database(overrides: { status?: "PENDING" | "READY" | "REJECTED"; expiresAt?: Date | null; verifiedAt?: Date | null; memberships?: number; intents?: unknown[]; orderSnapshots?: unknown[]; artifacts?: Array<{ status: string; verifiedAt?: Date | null }> } = {}) {
  const asset = { id: "asset-123", status: overrides.status ?? "READY", byteSize: 400, expiresAt: overrides.expiresAt ?? null, verifiedAt: overrides.verifiedAt ?? new Date("2026-06-01T00:00:00Z"), createdAt: new Date("2026-06-01T00:00:00Z"), designMemberships: Array.from({ length: overrides.memberships ?? 0 }, (_, index) => ({ designId: `design-${index}` })) };
  return { uploadedAsset: { findUnique: async () => asset }, checkoutIntent: { findMany: async () => (overrides.intents ?? []).map((snapshot) => ({ snapshot })) }, orderItem: { findMany: async () => (overrides.orderSnapshots ?? []).map((designSnapshot) => ({ designSnapshot })) }, productionArtifact: { findMany: async () => overrides.artifacts ?? [] } } as unknown as PrismaClient;
}

test("PENDING retention respects expiry plus safety grace", async () => {
  const expired = createAssetEligibilityService(database({ status: "PENDING", expiresAt: new Date("2026-08-08T10:00:00Z"), verifiedAt: null }), config());
  const active = createAssetEligibilityService(database({ status: "PENDING", expiresAt: new Date("2026-08-08T11:30:00Z"), verifiedAt: null }), config());
  assert.equal((await expired("asset-123", now)).reason, "ELIGIBLE_EXPIRED_PENDING");
  assert.equal((await active("asset-123", now)).reason, "BLOCKED_BY_GRACE_PERIOD");
});

test("READY unused retention respects configured grace", async () => {
  assert.equal((await createAssetEligibilityService(database({ verifiedAt: new Date("2026-08-01T00:00:00Z") }), config())("asset-123", now)).reason, "BLOCKED_BY_GRACE_PERIOD");
  assert.equal((await createAssetEligibilityService(database({ verifiedAt: new Date("2026-06-01T00:00:00Z") }), config())("asset-123", now)).reason, "ELIGIBLE_READY_UNUSED_GRACE_ELAPSED");
});

test("one or multiple DesignAsset references block eligibility", async () => {
  for (const memberships of [1, 2]) assert.equal((await createAssetEligibilityService(database({ memberships }), config())("asset-123", now)).reason, "BLOCKED_BY_DESIGN");
});

test("active CheckoutIntent references block eligibility and malformed snapshots fail closed", async () => {
  assert.equal((await createAssetEligibilityService(database({ intents: [authorizedCheckoutSnapshot("asset-123")] }), config())("asset-123", now)).reason, "BLOCKED_BY_ACTIVE_CHECKOUT");
  assert.equal((await createAssetEligibilityService(database({ intents: [{ broken: true, assetId: "asset-123" }] }), config())("asset-123", now)).reason, "INCIDENT_MALFORMED_SNAPSHOT");
});

test("paid artifact states protect source and all READY can permit eligibility", async () => {
  const paid = { orderSnapshots: [{ assets: [{ id: "asset-123" }] }] };
  assert.equal((await createAssetEligibilityService(database({ ...paid, artifacts: [{ status: "PENDING" }] }), config())("asset-123", now)).reason, "BLOCKED_BY_NONREADY_PRODUCTION_ARTIFACT");
  assert.equal((await createAssetEligibilityService(database({ ...paid, artifacts: [{ status: "INTEGRITY_FAILURE" }] }), config())("asset-123", now)).reason, "BLOCKED_BY_INTEGRITY_FAILURE");
  assert.equal((await createAssetEligibilityService(database({ ...paid, artifacts: [{ status: "READY", verifiedAt: new Date("2026-06-01T00:00:00Z") }] }), config())("asset-123", now)).reason, "ELIGIBLE_READY_UNUSED_GRACE_ELAPSED");
  assert.equal((await createAssetEligibilityService(database(paid), config())("asset-123", now)).reason, "INCIDENT_MISSING_EXPECTED_RECORD");
});

test("legacy admin dependency blocks paid source independently of anonymous cookies", async () => {
  const paid = database({ orderSnapshots: [{ assets: [{ id: "asset-123" }] }], artifacts: [{ status: "READY", verifiedAt: new Date("2026-06-01T00:00:00Z") }] });
  assert.equal((await createAssetEligibilityService(paid, config(true))("asset-123", now)).reason, "BLOCKED_BY_LEGACY_ADMIN_DEPENDENCY");
});

test("paid source remains protected for exactly 30 days after a verified READY SOURCE_COPY", async () => {
  const paid = { orderSnapshots: [{ assets: [{ id: "asset-123" }] }] };
  const withinOverlap = database({ ...paid, artifacts: [{ status: "READY", verifiedAt: new Date("2026-07-10T12:00:00Z") }] });
  const afterOverlap = database({ ...paid, artifacts: [{ status: "READY", verifiedAt: new Date("2026-07-09T12:00:00Z") }] });
  assert.equal((await createAssetEligibilityService(withinOverlap, config())("asset-123", now)).reason, "BLOCKED_BY_GRACE_PERIOD");
  assert.equal((await createAssetEligibilityService(afterOverlap, config())("asset-123", now)).reason, "ELIGIBLE_READY_UNUSED_GRACE_ELAPSED");
});
