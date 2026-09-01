import test from "node:test";
import assert from "node:assert/strict";
process.env.DATABASE_URL ??= "postgresql://user:password@localhost:5432/payment_reconciliation_errors_test";
const { createPaymentReconciliationService } = await import("../lib/payments/stripe/reconciliation-service.ts");
const { StripePaymentError } = await import("../lib/payments/stripe/errors.ts");

test("genuine database failures remain DATABASE_UNAVAILABLE after bounded retries",async()=>{let attempts=0;const database={$transaction:async()=>{attempts++;throw new Error("connection unavailable");}} as never;const service=createPaymentReconciliationService(database);await assert.rejects(()=>service.processVerifiedPayment({} as never),(error:unknown)=>error instanceof StripePaymentError&&error.code==="DATABASE_UNAVAILABLE"&&error.status===503);assert.equal(attempts,3);});
