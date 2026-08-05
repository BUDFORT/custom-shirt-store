import { ProductStatus, VariantStatus } from "../generated/prisma/enums.ts";
import { deriveStockStatus } from "../catalog/stock.ts";
import { CartValidationError, sanitizedError } from "./errors.ts";
import type { CartValidationRepository, ValidationVariantRecord } from "./repository.ts";
import type { RevalidateCartRequest, RevalidationResult, RevalidateCartResponse, ValidateAddRequest, ValidateAddResponse, ValidatedCartItemDto } from "./types.ts";

function assertEnabled() {
  if (process.env.CART_SERVER_VALIDATION === "disabled") throw new CartValidationError("VALIDATION_DISABLED", "Cart additions are temporarily unavailable for maintenance.", 503);
}
function legacyKey(value:{productSlug:string;color:string;size:string}) { return JSON.stringify([value.productSlug,value.color,value.size]); }
function imageFor(record:NonNullable<ValidationVariantRecord>) { return record.images[0] ?? record.product.images[0] ?? null; }
function authoritative(record:NonNullable<ValidationVariantRecord>, quantity:number):ValidatedCartItemDto {
  const image=imageFor(record); const available=Math.max(0,record.inventory?.quantity??0); const threshold=Math.max(0,record.inventory?.lowStockThreshold??0);
  return { productId:record.product.id,productSlug:record.product.slug,productName:record.product.name,categoryName:record.product.category.name,variantId:record.id,sku:record.sku,color:record.color,colorHex:record.colorHex,size:record.size,unitPriceCents:record.priceCents,currency:"USD",quantity,stockStatus:deriveStockStatus(available,threshold),maximumQuantity:Math.min(99,available),visual:{imageUrl:image?.url??null,imageAlt:image?.altText??null,art:record.product.art,accent:record.product.accent} };
}
function availability(record:ValidationVariantRecord) {
  if (!record) return {status:"VARIANT_UNAVAILABLE" as const,message:"This variant is no longer available."};
  if (record.product.status!==ProductStatus.ACTIVE) return {status:"PRODUCT_UNAVAILABLE" as const,message:"This product is no longer available."};
  if (record.status!==VariantStatus.ACTIVE) return {status:"VARIANT_UNAVAILABLE" as const,message:"This variant is no longer available."};
  if (!record.inventory||record.inventory.quantity<=0) return {status:"INVENTORY_UNAVAILABLE" as const,message:"This item is currently out of stock."};
  return null;
}
function resultFor(item:RevalidateCartRequest["items"][number],record:ValidationVariantRecord):RevalidationResult {
  const unavailable=availability(record);
  if(unavailable)return{clientItemId:item.clientItemId,status:unavailable.status,authoritativeItem:record?authoritative(record,item.quantity):null,message:unavailable.message};
  const fresh=authoritative(record!,item.quantity);
  if(item.quantity>fresh.maximumQuantity)return{clientItemId:item.clientItemId,status:"INSUFFICIENT_INVENTORY",authoritativeItem:fresh,message:`Only ${fresh.maximumQuantity} available.`};
  if(item.storageVersion===2&&item.previousUnitPriceCents!==fresh.unitPriceCents)return{clientItemId:item.clientItemId,status:"PRICE_CHANGED",authoritativeItem:fresh,previousUnitPriceCents:item.previousUnitPriceCents,message:"The price changed and your subtotal was updated."};
  return{clientItemId:item.clientItemId,status:"VALID",authoritativeItem:fresh};
}

export function createCartValidationService(repository:CartValidationRepository) { return {
  async validateAdd(input:ValidateAddRequest):Promise<ValidateAddResponse> {
    assertEnabled();
    try {
      const record=await repository.findVariantById(input.variantId); const unavailable=availability(record);
      if(unavailable){const code=unavailable.status==="PRODUCT_UNAVAILABLE"?"PRODUCT_UNAVAILABLE":unavailable.status==="VARIANT_UNAVAILABLE"?"VARIANT_UNAVAILABLE":"INVENTORY_UNAVAILABLE";throw new CartValidationError(code,unavailable.message,code==="INVENTORY_UNAVAILABLE"?409:404);}
      if((input.product.id&&input.product.id!==record!.product.id)||(input.product.slug&&input.product.slug!==record!.product.slug))throw new CartValidationError("VARIANT_UNAVAILABLE","That variant does not belong to the selected product.",404);
      if(input.color!==record!.color||input.size!==record!.size)throw new CartValidationError("SELECTION_MISMATCH","The selected color or size no longer matches this variant.",409);
      const resulting=input.currentCartQuantity+input.requestedQuantity; const maximum=Math.min(99,record!.inventory!.quantity);
      if(resulting>maximum)throw new CartValidationError("INSUFFICIENT_INVENTORY",`Only ${maximum} available.`,409,maximum);
      return{item:authoritative(record!,resulting)};
    } catch(error) { throw sanitizedError(error); }
  },
  async revalidate(input:RevalidateCartRequest):Promise<RevalidateCartResponse> {
    assertEnabled();
    try {
      const current=input.items.filter((item)=>item.storageVersion===2); const legacy=input.items.filter((item)=>item.storageVersion===1);
      const [currentRecords,legacyRecords]=await Promise.all([repository.findVariantsByIds(current.map((item)=>item.variantId)),repository.findLegacyVariants(legacy)]);
      const byId=new Map(currentRecords.map((record)=>[record.id,record])); const byLegacy=new Map(legacyRecords.map((record)=>[legacyKey({productSlug:record.product.slug,color:record.color,size:record.size}),record]));
      const results=input.items.map((item)=>resultFor(item,item.storageVersion===2?byId.get(item.variantId)??null:byLegacy.get(legacyKey(item))??null));
      return{validatedAt:new Date().toISOString(),results};
    } catch(error) { throw sanitizedError(error); }
  },
}; }
