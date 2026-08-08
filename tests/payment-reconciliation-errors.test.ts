import test from "node:test";
import assert from "node:assert/strict";
import { createPaymentReconciliationService } from "../lib/payments/stripe/reconciliation-service.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";

test("genuine database failures remain DATABASE_UNAVAILABLE after bounded retries",async()=>{let attempts=0;const database={$transaction:async()=>{attempts++;throw new Error("connection unavailable");}} as never;const service=createPaymentReconciliationService(database);await assert.rejects(()=>service.processVerifiedPayment({} as never),(error:unknown)=>error instanceof StripePaymentError&&error.code==="DATABASE_UNAVAILABLE"&&error.status===503);assert.equal(attempts,3);});
