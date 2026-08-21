import test from "node:test";
import assert from "node:assert/strict";
import { projectStripeTaxV1Checkout } from "../lib/payments/stripe/tax-v1-projection.ts";
import { buildPendingStripeTaxSnapshot } from "../lib/tax/v1-policy.ts";
import { address, validatedItem } from "./helpers/checkout-fixtures.ts";

test("Tax V1 projection uses only the approved server tax code and exclusive tax",()=>{
  const item=validatedItem(4800,2),tax=buildPendingStripeTaxSnapshot({items:[item],shippingAddress:address,merchandiseSubtotalCents:9600,discountCents:0,shippingCents:800});
  const result=projectStripeTaxV1Checkout({correlationId:"correlation",currency:"usd",customerEmail:"a@example.com",shippingAddress:address,items:[{productId:item.productId,variantId:item.variantId,sku:item.sku,productName:item.productName,variantDescription:"Black / M",quantity:2,unitAmountCents:4800}],subtotalCents:9600,discountCents:0,shippingCents:800,taxCents:0,totalCents:10400},tax);
  assert.equal(result.automaticTax.enabled,true);assert.equal(result.lineItems[0].price_data?.product_data?.tax_code,"txcd_30011000");assert.equal(result.lineItems[0].price_data?.tax_behavior,"exclusive");assert.equal(result.shippingRate.tax_code,"txcd_92010001");
});
