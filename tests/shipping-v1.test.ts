import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeShippingDestination,
  quoteShippingV1,
  USPS_GROUND_ADVANTAGE_NAME,
} from "../lib/shipping/v1-policy.ts";
import { validatedItem, address } from "./helpers/checkout-fixtures.ts";
import { CheckoutError } from "../lib/checkout/errors.ts";
test("continental states and DC normalize while excluded destinations fail closed", () => {
  for (const state of ["VA", "New York", "CA", "District of Columbia"])
    assert.equal(
      normalizeShippingDestination({ ...address, region: state }).countryCode,
      "US",
    );
  for (const state of ["AK", "HI", "PR", "GU", "ZZ", "AE"])
    assert.throws(
      () => normalizeShippingDestination({ ...address, region: state }),
      CheckoutError,
    );
  for (const city of ["APO", "FPO", "DPO"])
    assert.throws(
      () => normalizeShippingDestination({ ...address, city, region: "VA" }),
      CheckoutError,
    );
});
test("ZIP formats are constrained to five digits or ZIP+4", () => {
  assert.equal(
    normalizeShippingDestination({ ...address, postalCode: "12345-6789" })
      .postalCode,
    "12345-6789",
  );
  for (const postalCode of ["1234", "123456", "ABCDE", "12345 6789"])
    assert.throws(
      () => normalizeShippingDestination({ ...address, postalCode }),
      CheckoutError,
    );
});
test("Stripe Checkout owns shipping price for every product family and mixed carts", () => {
  const families = [
    "APPAREL",
    "PRINTED_PACKAGING",
    "LARGE_FORMAT_PRINT",
    "STICKER_DECAL",
    "DTF_TRANSFER",
    "ACCESSORY",
  ];
  const items = families.map((productFamily, index) => ({
    ...validatedItem(),
    lineId: `line-${index}`,
    productFamily,
    shippingClass: (index ? "UNSUPPORTED" : "APPAREL") as
      "APPAREL" | "UNSUPPORTED",
  }));
  const result = quoteShippingV1({
    shippingAddress: address,
    items,
    merchandiseSubtotalCents: 4800,
    discountCents: 0,
  });
  assert.equal(result.amountCents, 0);
  assert.equal(result.serviceName, USPS_GROUND_ADVANTAGE_NAME);
  assert.equal(result.policyVersion, "stripe-checkout");
});
test("the compatibility projection does not accept browser-selected shipping services", () => {
  const result = quoteShippingV1({
    shippingAddress: address,
    items: [validatedItem()],
    merchandiseSubtotalCents: 4800,
    discountCents: 0,
    requestedServiceId: "other",
  });
  assert.equal(result.amountCents, 0);
});
