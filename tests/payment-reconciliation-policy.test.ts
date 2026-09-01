import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../lib/payments/stripe/reconciliation-service.ts", import.meta.url), "utf8");
test("reconciliation projects immutable authorized merchandise and verified collection facts", () => {
  assert.match(source, /skuSnapshot: line\.skuSnapshot/); assert.match(source, /productNameSnapshot: line\.productNameSnapshot/); assert.match(source, /variantDescriptionSnapshot: line\.variantDescriptionSnapshot/); assert.match(source, /unitPriceCents: line\.unitPriceCents/); assert.match(source, /quantity: line\.quantity/); assert.match(source, /email: input\.customer\.email/); assert.match(source, /shippingAddressId: shipping\.id/); assert.match(source, /totalCents: input\.totalCents/);
});
test("reconciliation retains inventory, artwork, and production-artifact safety gates", () => {
  assert.match(source, /quantity: \{ gte: line\.quantity \}/); assert.match(source, /INVENTORY_INSUFFICIENT/); assert.match(source, /DESIGN_UNAVAILABLE/); assert.match(source, /ARTWORK_UNAVAILABLE/); assert.match(source, /buildSourceArtifactClaims/); assert.match(source, /createProductionArtifactService/);
});
test("payment lifecycle keeps received, review, and order-created boundaries without refund transitions", () => {
  assert.match(source, /status: reason \? "REVIEW_REQUIRED" : "RECEIVED"/); assert.match(source, /status: "ORDER_CREATED"/); assert.match(source, /markCheckoutIntentReviewRequired/); assert.doesNotMatch(source, /REFUND_REQUIRED|REFUNDED/);
});
