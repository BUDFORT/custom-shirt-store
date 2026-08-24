import { CartValidationError } from "./errors.ts";
import { MAX_CART_ITEMS, MAX_CART_REQUEST_BYTES, type RevalidateCartRequest, type RevalidateItemRequest, type ValidateAddRequest } from "./types.ts";

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
const quantity = (value: unknown, allowZero = false): value is number => Number.isInteger(value) && Number(value) >= (allowZero ? 0 : 1) && Number(value) <= 99;

export async function readJsonBody(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_CART_REQUEST_BYTES) throw new CartValidationError("INVALID_REQUEST", "The cart request is too large.", 413);
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_CART_REQUEST_BYTES) throw new CartValidationError("INVALID_REQUEST", "The cart request is too large.", 413);
  try { return JSON.parse(body); } catch { throw new CartValidationError("INVALID_REQUEST", "The cart request is invalid.", 400); }
}

export function parseValidateAdd(value: unknown): ValidateAddRequest {
  if (!object(value) || !object(value.product) || !text(value.variantId) || !text(value.color) || !text(value.size) || !quantity(value.requestedQuantity) || !quantity(value.currentCartQuantity, true)) throw new CartValidationError("INVALID_REQUEST", "Review the selected variant and quantity.", 400);
  const id = value.product.id; const slug = value.product.slug;
  if ((id !== undefined && !text(id)) || (slug !== undefined && !text(slug)) || (!id && !slug)) throw new CartValidationError("INVALID_REQUEST", "A product identifier is required.", 400);
  if (Number(value.requestedQuantity) + Number(value.currentCartQuantity) > 99) throw new CartValidationError("INSUFFICIENT_INVENTORY", "The resulting quantity exceeds the cart limit.", 409, 99);
  if(value.designId!==undefined&&!text(value.designId))throw new CartValidationError("INVALID_REQUEST","The custom design reference is invalid.",400);
  if(value.currentVariantQuantity!==undefined&&!quantity(value.currentVariantQuantity,true))throw new CartValidationError("INVALID_REQUEST","Review the selected variant quantity.",400);
  return { product: { ...(id ? { id } : {}), ...(slug ? { slug } : {}) }, variantId:value.variantId,...(value.designId?{designId:value.designId}:{}), color:value.color, size:value.size, requestedQuantity:value.requestedQuantity, currentCartQuantity:value.currentCartQuantity,...(value.currentVariantQuantity!==undefined?{currentVariantQuantity:Number(value.currentVariantQuantity)}:{}) };
}

function parseItem(value: unknown): RevalidateItemRequest {
  if (!object(value) || !text(value.clientItemId) || !quantity(value.quantity)) throw new CartValidationError("INVALID_REQUEST", "A cart item is invalid.", 400);
  if (value.storageVersion === 2 && text(value.variantId) && (value.designId===undefined||text(value.designId)) && Number.isInteger(value.previousUnitPriceCents) && Number(value.previousUnitPriceCents) >= 0) return { clientItemId:value.clientItemId, storageVersion:2, variantId:value.variantId,...(value.designId?{designId:value.designId}:{}), quantity:value.quantity, previousUnitPriceCents:Number(value.previousUnitPriceCents) };
  if (value.storageVersion === 1 && text(value.productSlug) && text(value.color) && text(value.size)) return { clientItemId:value.clientItemId, storageVersion:1, productSlug:value.productSlug, color:value.color, size:value.size, quantity:value.quantity };
  throw new CartValidationError("INVALID_REQUEST", "A cart item is invalid.", 400);
}

export function parseRevalidate(value: unknown): RevalidateCartRequest {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > MAX_CART_ITEMS) throw new CartValidationError("INVALID_REQUEST", `A cart can contain at most ${MAX_CART_ITEMS} items.`, 400);
  const items=value.items.map(parseItem); const ids=new Set(items.map((item)=>item.clientItemId));
  if(ids.size!==items.length) throw new CartValidationError("INVALID_REQUEST", "Cart item identifiers must be unique.", 400);
  return { items };
}
