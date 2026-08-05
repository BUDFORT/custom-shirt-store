import type { InventoryRecord, Money, OrderItemRecord, OrderRecord, OrderStatus, ProductVariantRecord } from "./model.ts";

export function isMoney(value: Money): boolean { return Number.isSafeInteger(value.amount) && value.amount >= 0 && value.currency === "USD"; }
export function availableQuantity(inventory: InventoryRecord): number { return Math.max(0, inventory.onHand - inventory.reserved); }
export function canSell(inventory: InventoryRecord, quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity > 0 && (inventory.allowBackorder || availableQuantity(inventory) >= quantity);
}
export function validateVariant(variant: ProductVariantRecord): string[] {
  const errors: string[] = [];
  if (!variant.sku.trim()) errors.push("Variant SKU is required.");
  if (!variant.color.trim()) errors.push("Variant color is required.");
  if (!variant.size.trim()) errors.push("Variant size is required.");
  if (!isMoney(variant.price)) errors.push("Variant price must be non-negative integer USD minor units.");
  if (variant.compareAtPrice && (!isMoney(variant.compareAtPrice) || variant.compareAtPrice.amount <= variant.price.amount)) errors.push("Compare-at price must exceed the selling price.");
  return errors;
}
export function calculateOrderSubtotal(items: readonly OrderItemRecord[]): Money {
  return { amount: items.reduce((total, item) => total + item.unitPrice.amount * item.quantity, 0), currency: "USD" };
}
export function validateOrderTotals(order: OrderRecord, items: readonly OrderItemRecord[]): string[] {
  const errors: string[] = []; const subtotal = calculateOrderSubtotal(items);
  if (subtotal.amount !== order.subtotal.amount) errors.push("Order subtotal does not match its item snapshots.");
  const expected = order.subtotal.amount - order.discountTotal.amount + order.shippingTotal.amount + order.taxTotal.amount;
  if (expected !== order.grandTotal.amount) errors.push("Order grand total does not reconcile.");
  if ([order.subtotal, order.discountTotal, order.shippingTotal, order.taxTotal, order.grandTotal].some((money) => !isMoney(money))) errors.push("Order money values must be non-negative integer USD minor units.");
  return errors;
}
const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "cancelled"], confirmed: ["processing", "cancelled"], processing: ["fulfilled", "cancelled"], fulfilled: ["refunded"], cancelled: [], refunded: [],
};
export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean { return transitions[from].includes(to); }
