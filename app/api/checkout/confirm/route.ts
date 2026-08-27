import "server-only";
import { prisma } from "@/lib/prisma";
import { getCurrentCustomer } from "@/lib/customer-auth/session";
import { createCheckoutConfirmationRecoveryService } from "@/lib/checkout/confirmation-recovery";
import { stripeSandboxConfig } from "@/lib/payments/stripe/config";
import { createStripeCheckoutVerificationService, type CheckoutIntentReader } from "@/lib/payments/stripe/checkout-verification";
import { createPaymentReconciliationService } from "@/lib/payments/stripe/reconciliation-service";

const MAX_BYTES = 2_000;
const sessionPattern = /^cs_(?:test|live)_[A-Za-z0-9_]{8,}$/;
const attempts = new Map<string, { count: number; resetAt: number }>();

export function resetCheckoutConfirmRateLimits() {
  attempts.clear();
}

function rateLimit(request: Request, sessionId: string, now = Date.now()) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${ip}:${sessionId}`;
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  current.count += 1;
  if (current.count > 30) throw new Error("RATE_LIMITED");
}

async function readBody(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new Error("INVALID_REQUEST");
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BYTES) throw new Error("INVALID_REQUEST");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error("INVALID_REQUEST");
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => key !== "sessionId")) throw new Error("INVALID_REQUEST");
  const sessionId = (body as { sessionId?: unknown }).sessionId;
  if (typeof sessionId !== "string" || !sessionPattern.test(sessionId)) throw new Error("INVALID_SESSION");
  return sessionId;
}

const service = createCheckoutConfirmationRecoveryService({
  database: prisma,
  verifier: createStripeCheckoutVerificationService(stripeSandboxConfig, prisma as unknown as CheckoutIntentReader),
  reconciliation: createPaymentReconciliationService(prisma),
  currentCustomer: getCurrentCustomer,
});

export async function POST(request: Request) {
  try {
    const sessionId = await readBody(request);
    rateLimit(request, sessionId);
    const result = await service.confirm(sessionId);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "RATE_LIMITED") return Response.json({ status: "RETRYABLE_ERROR" }, { status: 429, headers: { "Cache-Control": "no-store" } });
    return Response.json({ status: message === "INVALID_SESSION" ? "INVALID_SESSION" : "RETRYABLE_ERROR" }, { status: message === "INVALID_SESSION" ? 400 : 503, headers: { "Cache-Control": "no-store" } });
  }
}
