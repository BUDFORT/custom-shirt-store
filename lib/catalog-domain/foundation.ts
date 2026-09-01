import { createHash } from "node:crypto";

export type OptionValueType = "ENUM" | "TEXT" | "INTEGER" | "DECIMAL" | "DIMENSION";
export type CommercialOptionValue = Readonly<{ key: string; label: string; valueType: OptionValueType; canonicalValue: string; value: unknown }>;
export type PrintAreaCharge = Readonly<{ printAreaKey: string; amountCents: number; active: boolean }>;
export type InventoryPolicy = "TRACKED" | "MADE_TO_ORDER" | "UNLIMITED";

export function optionSignature(values: readonly Pick<CommercialOptionValue, "key" | "canonicalValue">[]) {
  const normalized = values.map((value) => ({ key: value.key.trim().toLowerCase(), value: value.canonicalValue.trim() })).sort((a, b) => a.key.localeCompare(b.key));
  if (!normalized.length || normalized.some((value) => !value.key || !value.value) || new Set(normalized.map((value) => value.key)).size !== normalized.length) throw new Error("Variant option values are invalid.");
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function permittedPrintAreaKeys(templateKeys: readonly string[], explicitKeys: readonly string[]) {
  const template = new Set(templateKeys);
  if (!explicitKeys.length) return [...template]; // Compatibility: legacy variants retain template-wide access.
  if (explicitKeys.some((key) => !template.has(key))) throw new Error("A variant print area is not part of its assigned template.");
  return [...new Set(explicitKeys)];
}

export function priceCommercialVariant(input: { basePriceCents: number; selectedPrintAreaKeys: readonly string[]; permittedPrintAreaKeys: readonly string[]; charges: readonly PrintAreaCharge[] }) {
  if (!Number.isSafeInteger(input.basePriceCents) || input.basePriceCents < 0) throw new Error("Base price is invalid.");
  const permitted = new Set(input.permittedPrintAreaKeys);
  const selected = [...new Set(input.selectedPrintAreaKeys)];
  if (selected.some((key) => !permitted.has(key))) throw new Error("A selected print area is not permitted for this variant.");
  const chargeByKey = new Map(input.charges.filter((charge) => charge.active).map((charge) => [charge.printAreaKey, charge.amountCents]));
  const printAreaCharges = selected.map((printAreaKey) => {
    const amountCents = chargeByKey.get(printAreaKey) ?? 0;
    if (!Number.isSafeInteger(amountCents) || amountCents < 0) throw new Error("Print area price is invalid.");
    return { printAreaKey, amountCents };
  });
  const unitPriceCents = printAreaCharges.reduce((total, charge) => total + charge.amountCents, input.basePriceCents);
  if (!Number.isSafeInteger(unitPriceCents)) throw new Error("Commercial price is invalid.");
  return Object.freeze({ basePriceCents: input.basePriceCents, printAreaCharges: Object.freeze(printAreaCharges), unitPriceCents });
}

export function inventoryAvailability(policy: InventoryPolicy | null | undefined, inventoryQuantity: number | null | undefined, requestedQuantity: number) {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1) return { available: false, maximumQuantity: 0 } as const;
  if ((policy ?? "TRACKED") !== "TRACKED") return { available: true, maximumQuantity: 99 } as const;
  const quantity = Math.max(0, inventoryQuantity ?? 0);
  return { available: quantity >= requestedQuantity, maximumQuantity: Math.min(99, quantity) } as const;
}
