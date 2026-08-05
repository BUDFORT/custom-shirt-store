import test from "node:test";
import assert from "node:assert/strict";
import { availableQuantity, calculateOrderSubtotal, canSell, canTransitionOrder, isMoney, validateVariant } from "../lib/commerce/invariants.ts";
import type { InventoryRecord, OrderItemRecord, ProductVariantRecord } from "../lib/commerce/model.ts";

const now = "2026-08-04T12:00:00.000Z";
test("money uses safe non-negative integer minor units", () => { assert.equal(isMoney({ amount: 4800, currency: "USD" }), true); assert.equal(isMoney({ amount: 48.5, currency: "USD" }), false); assert.equal(isMoney({ amount: -1, currency: "USD" }), false); });
test("inventory availability subtracts reservations and blocks overselling", () => { const inventory: InventoryRecord = { id:"inv_1",variantId:"var_1",onHand:10,reserved:3,allowBackorder:false,version:1,updatedAt:now }; assert.equal(availableQuantity(inventory),7); assert.equal(canSell(inventory,7),true); assert.equal(canSell(inventory,8),false); assert.equal(canSell(inventory,0),false); });
test("variant validation requires a valid SKU, option values, and price", () => { const variant: ProductVariantRecord = { id:"var_1",productId:"prod_1",sku:"",color:"Ink",size:"M",price:{amount:4800,currency:"USD"},compareAtPrice:null,status:"active",imageKeys:[],createdAt:now,updatedAt:now }; assert.deepEqual(validateVariant(variant),["Variant SKU is required."]); });
test("order subtotal is calculated from immutable item prices", () => { const items: OrderItemRecord[] = [{ id:"item_1",orderId:"ord_1",productId:"prod_1",variantId:"var_1",customizationId:null,skuSnapshot:"CORE-INK-M",productNameSnapshot:"Core Tee",variantDescriptionSnapshot:"Ink / M",quantity:2,unitPrice:{amount:4800,currency:"USD"},lineSubtotal:{amount:9600,currency:"USD"} }]; assert.deepEqual(calculateOrderSubtotal(items),{amount:9600,currency:"USD"}); });
test("order state transitions reject backwards and terminal changes", () => { assert.equal(canTransitionOrder("pending","confirmed"),true); assert.equal(canTransitionOrder("fulfilled","processing"),false); assert.equal(canTransitionOrder("cancelled","confirmed"),false); });
