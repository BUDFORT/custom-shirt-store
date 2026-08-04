import test from "node:test";
import assert from "node:assert/strict";
import { products } from "../lib/products.ts";
import { addCartItem, cartTotal, parseCart, serializeCart, updateCartItemQuantity, variantId } from "../lib/cart.ts";

const product = products[0];
test("identical variants merge while different variants remain separate", () => {
  const first = addCartItem([], product, "Ink", "M", 1)!;
  const merged = addCartItem(first, product, "Ink", "M", 2)!;
  const separate = addCartItem(merged, product, "Bone", "M", 1)!;
  assert.equal(separate.length, 2); assert.equal(separate[0].quantity, 3); assert.notEqual(separate[0].id, separate[1].id);
});
test("invalid variants and quantities are rejected", () => {
  assert.equal(addCartItem([], product, "Missing", "M", 1), null);
  assert.equal(addCartItem([], product, "Ink", "Missing", 1), null);
  assert.equal(addCartItem([], product, "Ink", "M", -1), null);
  assert.equal(updateCartItemQuantity([], variantId(product.slug, "Ink", "M"), 0), null);
});
test("storage round-trips valid items and safely discards malformed data", () => {
  const items = addCartItem([], product, "Ink", "M", 2)!;
  assert.deepEqual(parseCart(serializeCart(items)), items);
  assert.deepEqual(parseCart("not json"), []); assert.deepEqual(parseCart('{"version":1,"items":[{"quantity":-2}]}'), []);
});
test("totals track quantity changes and removals", () => {
  const items = addCartItem([], product, "Ink", "M", 2)!;
  assert.equal(cartTotal(items), product.price * 2);
  const updated = updateCartItemQuantity(items, items[0].id, 3)!;
  assert.equal(cartTotal(updated), product.price * 3); assert.equal(cartTotal([]), 0);
});
