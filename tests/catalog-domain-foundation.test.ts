import test from "node:test";
import assert from "node:assert/strict";
import { inventoryAvailability, optionSignature, permittedPrintAreaKeys, priceCommercialVariant } from "../lib/catalog-domain/foundation.ts";

test("generic options produce stable signatures without SKU parsing", () => {
  const apparel = optionSignature([{ key: "size", canonicalValue: "XL" }, { key: "color", canonicalValue: "WHITE" }]);
  const reordered = optionSignature([{ key: "color", canonicalValue: "WHITE" }, { key: "size", canonicalValue: "XL" }]);
  const mylar = optionSignature([{ key: "bag_size", canonicalValue: "5X8" }, { key: "pack_count", canonicalValue: "100" }, { key: "print_coverage", canonicalValue: "FRONT_BACK" }]);
  assert.equal(apparel, reordered);
  assert.notEqual(apparel, mylar);
});

test("explicit print areas are enforced while legacy variants retain template access", () => {
  assert.deepEqual(permittedPrintAreaKeys(["front", "back"], ["front"]), ["front"]);
  assert.deepEqual(permittedPrintAreaKeys(["front", "back"], []), ["front", "back"]);
  assert.throws(() => permittedPrintAreaKeys(["front"], ["back"]));
});

test("server pricing combines base and selected print-area charges", () => {
  const priced = priceCommercialVariant({ basePriceCents: 2500, selectedPrintAreaKeys: ["front", "back"], permittedPrintAreaKeys: ["front", "back"], charges: [{ printAreaKey: "front", amountCents: 0, active: true }, { printAreaKey: "back", amountCents: 1500, active: true }] });
  assert.equal(priced.unitPriceCents, 4000);
  assert.deepEqual(priced.printAreaCharges, [{ printAreaKey: "front", amountCents: 0 }, { printAreaKey: "back", amountCents: 1500 }]);
  assert.throws(() => priceCommercialVariant({ basePriceCents: 2500, selectedPrintAreaKeys: ["back"], permittedPrintAreaKeys: ["front"], charges: [] }));
});

test("inventory policy preserves tracked protection and permits made-to-order and unlimited SKUs", () => {
  assert.deepEqual(inventoryAvailability("TRACKED", 0, 1), { available: false, maximumQuantity: 0 });
  assert.deepEqual(inventoryAvailability("TRACKED", 3, 2), { available: true, maximumQuantity: 3 });
  assert.deepEqual(inventoryAvailability("MADE_TO_ORDER", null, 1), { available: true, maximumQuantity: 99 });
  assert.deepEqual(inventoryAvailability("UNLIMITED", null, 1), { available: true, maximumQuantity: 99 });
});
