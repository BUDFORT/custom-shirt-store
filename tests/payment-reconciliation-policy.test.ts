import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../lib/payments/stripe/reconciliation-service.ts",import.meta.url),"utf8");
test("fulfillment uses the paid snapshot while retaining inventory and artwork guards",()=>{assert.match(source,/quantity:\{gte:quantity\}/);assert.match(source,/INVENTORY_INSUFFICIENT/);assert.match(source,/DESIGN_UNAVAILABLE/);assert.match(source,/ARTWORK_UNAVAILABLE/);assert.doesNotMatch(source,/variant\.status|variant\.sku|variant\.priceCents|variant\.product\.status/);});
test("missing intent linkage is durable review, never automatic fulfillment",()=>{assert.match(source,/RECOVERED_STRIPE/);assert.match(source,/INTENT_NOT_FOUND/);assert.match(source,/if\(receipt\.payment\.status==="REVIEW_REQUIRED"\)return/);});
test("payment receipt commits separately before fulfillment",()=>{assert.match(source,/const receipt=await receive\(input\),result=await fulfill\(receipt,input\)/);assert.match(source,/materializeAfterCommit/);assert.match(source,/isolationLevel:"Serializable"/);});
