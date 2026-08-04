import { getProduct, type Product } from "./products.ts";

export const CART_STORAGE_KEY = "thread-form-cart";
export const CART_STORAGE_VERSION = 1;
export const MAX_ITEM_QUANTITY = 99;

export type CartItem = {
  id: string;
  product: Product;
  color: string;
  size: string;
  quantity: number;
};

type StoredItem = { productSlug: string; color: string; size: string; quantity: number };
type StoredCart = { version: number; items: StoredItem[] };

export function variantId(productSlug: string, color: string, size: string) {
  return JSON.stringify([productSlug, color, size]);
}

export function isValidQuantity(quantity: unknown): quantity is number {
  return Number.isInteger(quantity) && Number(quantity) >= 1 && Number(quantity) <= MAX_ITEM_QUANTITY;
}

export function createCartItem(product: Product, color: string, size: string, quantity: number): CartItem | null {
  const catalogProduct = getProduct(product.slug);
  if (!catalogProduct || !catalogProduct.colors.some((item) => item.name === color) || !catalogProduct.sizes.includes(size) || !isValidQuantity(quantity)) return null;
  return { id: variantId(catalogProduct.slug, color, size), product: catalogProduct, color, size, quantity };
}

export function addCartItem(items: CartItem[], product: Product, color: string, size: string, quantity: number): CartItem[] | null {
  const incoming = createCartItem(product, color, size, quantity);
  if (!incoming) return null;
  const existing = items.find((item) => item.id === incoming.id);
  if (!existing) return [...items, incoming];
  return items.map((item) => item.id === incoming.id ? { ...item, quantity: Math.min(MAX_ITEM_QUANTITY, item.quantity + quantity) } : item);
}

export function updateCartItemQuantity(items: CartItem[], id: string, quantity: number): CartItem[] | null {
  if (!isValidQuantity(quantity) || !items.some((item) => item.id === id)) return null;
  return items.map((item) => item.id === id ? { ...item, quantity } : item);
}

export function cartTotal(items: CartItem[]) {
  return items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
}

export function serializeCart(items: CartItem[]): string {
  const payload: StoredCart = { version: CART_STORAGE_VERSION, items: items.map(({ product, color, size, quantity }) => ({ productSlug: product.slug, color, size, quantity })) };
  return JSON.stringify(payload);
}

export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("version" in value) || !("items" in value) || value.version !== CART_STORAGE_VERSION || !Array.isArray(value.items)) return [];
    return value.items.reduce<CartItem[]>((items, candidate: unknown) => {
      if (!candidate || typeof candidate !== "object" || !("productSlug" in candidate) || !("color" in candidate) || !("size" in candidate) || !("quantity" in candidate)) return items;
      const { productSlug, color, size, quantity } = candidate;
      if (typeof productSlug !== "string" || typeof color !== "string" || typeof size !== "string" || !isValidQuantity(quantity)) return items;
      const product = getProduct(productSlug);
      if (!product) return items;
      const next = addCartItem(items, product, color, size, quantity);
      return next ?? items;
    }, []);
  } catch { return []; }
}
