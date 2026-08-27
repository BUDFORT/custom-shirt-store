import { StripePaymentError, sanitizedStripePaymentError } from "./errors.ts";
import type { WebhookResult } from "./webhook-types.ts";

const MAX_WEBHOOK_BYTES = 1_000_000;

export type StripeWebhookHandlerService = {
  handle(payload: string, signature: string): Promise<WebhookResult>;
};

export function createStripeWebhookHandler(service: StripeWebhookHandlerService) {
  return async function POST(request: Request) {
    try {
      const signature = request.headers.get("stripe-signature");
      if (!signature) throw new StripePaymentError("INVALID_REQUEST", "Missing Stripe webhook signature.", 400);

      const declared = Number(request.headers.get("content-length") ?? 0);
      if (Number.isFinite(declared) && declared > MAX_WEBHOOK_BYTES) {
        throw new StripePaymentError("INVALID_REQUEST", "Stripe webhook payload is too large.", 413);
      }

      const payload = await request.text();
      if (new TextEncoder().encode(payload).byteLength > MAX_WEBHOOK_BYTES) {
        throw new StripePaymentError("INVALID_REQUEST", "Stripe webhook payload is too large.", 413);
      }

      // Keep this await explicit: the HTTP response must not be sent until the
      // durable receipt and reconciliation transaction have settled.
      const result = await service.handle(payload, signature);
      return Response.json({ received: true, status: result.status }, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      const safe = sanitizedStripePaymentError(error);
      const candidate = error as {
        name?: unknown;
        message?: unknown;
        code?: unknown;
        meta?: unknown;
        cause?: unknown;
        stack?: unknown;
      };
      console.error(JSON.stringify({
        eventName: "stripe_reconciliation_failure",
        errorName: typeof candidate.name === "string" ? candidate.name : undefined,
        errorMessage: typeof candidate.message === "string" ? candidate.message : undefined,
        errorCode: typeof candidate.code === "string" ? candidate.code : undefined,
        prismaMeta: candidate.meta && typeof candidate.meta === "object" ? candidate.meta : undefined,
        cause: candidate.cause instanceof Error
          ? { name: candidate.cause.name, message: candidate.cause.message, stack: process.env.NODE_ENV === "development" ? candidate.cause.stack : undefined }
          : undefined,
        ...(process.env.NODE_ENV === "development" && typeof candidate.stack === "string" ? { stack: candidate.stack } : {}),
      }));
      const status = safe.status === 400 || safe.status === 413 ? safe.status : 500;
      return Response.json({
        error: {
          code: safe.code,
          message: status === 500 ? "Stripe webhook processing failed and will be retried." : safe.message,
        },
      }, { status, headers: { "Cache-Control": "no-store" } });
    }
  };
}
