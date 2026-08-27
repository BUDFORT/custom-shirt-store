import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../lib/payments/stripe/reconciliation-service.ts",import.meta.url),"utf8");
test("fulfillment uses the paid snapshot while retaining inventory and artwork guards",()=>{assert.match(source,/quantity:\{gte:line\.quantity\}/);assert.match(source,/INVENTORY_INSUFFICIENT/);assert.match(source,/DESIGN_UNAVAILABLE/);assert.match(source,/ARTWORK_UNAVAILABLE/);assert.doesNotMatch(source,/variant\.status|variant\.sku|variant\.priceCents|variant\.product\.status/);});
test("missing intent linkage is durable review, never automatic fulfillment",()=>{assert.match(source,/RECOVERED_STRIPE/);assert.match(source,/INTENT_NOT_FOUND/);assert.match(source,/if\(receipt\.payment\.status==="REVIEW_REQUIRED"\)return/);});
test("payment receipt commits separately before fulfillment",()=>{assert.match(source,/const receipt=await receive\(input\),result=await fulfill\(receipt,input\)/);assert.match(source,/materializeAfterCommit/);assert.match(source,/isolationLevel:"Serializable"/);});
test("v4 fulfillment persists shipping and explicit tax facts",()=>{assert.match(source,/snapshot\.schemaVersion===2\|\|snapshot\.schemaVersion===3\|\|snapshot\.schemaVersion===4/);assert.match(source,/taxSnapshot="tax" in snapshot\?snapshot\.tax:undefined/);assert.match(source,/taxCents:hasTax\?input\.taxCents:snapshot\.pricing\.taxCents/);assert.match(source,/totalCents:hasTax\?input\.totalCents:snapshot\.pricing\.totalCents/);});
test("checkout intent status follows verified payment and fulfillment boundaries",()=>{assert.match(source,/markCheckoutIntentPaymentReceived\(tx,intent\.id\)/);assert.match(source,/markCheckoutIntentOrderCreated\(tx,payment\.checkoutIntentId\)/);assert.match(source,/markCheckoutIntentReviewRequired\(tx,checkoutIntentId\)/);});
test("confirmation recovery does not invent a webhook PaymentEvent",()=>{assert.match(source,/if\(input\.stripeEventId\)await tx\.paymentEvent\.upsert/);assert.match(source,/if\(input\.stripeEventId\)await tx\.paymentEvent\.update/);assert.doesNotMatch(source,/stripe_session_verified/);});
