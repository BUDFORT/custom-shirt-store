import "server-only";
import { createHash,randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.ts";
import type { OrderDraftDto } from "../../checkout/types.ts";
import type { ValidatedDesign } from "../../designs/types.ts";
import { StripePaymentError } from "./errors.ts";

export const CHECKOUT_INTENT_SNAPSHOT_VERSION=2;
export const CHECKOUT_INTENT_TTL_MS=30*60_000;
export type CheckoutIntentDesignSnapshot={designId:string;version:number;designHash:string;printSchemaVersion:number;configuration:ValidatedDesign["configuration"];assets:ValidatedDesign["assets"]};
export type CheckoutIntentSnapshotV1={schemaVersion:1;customer:OrderDraftDto["customer"];shippingAddress:OrderDraftDto["shippingAddress"];billingAddress:OrderDraftDto["billingAddress"];items:Array<{lineKey:string;productId:string;variantId:string;designId?:string;sku:string;productName:string;variantDescription:string;quantity:number;unitPriceCents:number;lineTotalCents:number;designSnapshot?:CheckoutIntentDesignSnapshot}>;pricing:{currency:"USD";subtotalCents:number;discountCents:number;shippingCents:number;taxCents:number;totalCents:number;shippingServiceId:string};validatedAt:string};
export type CheckoutIntentSnapshotV2=Omit<CheckoutIntentSnapshotV1,"schemaVersion">&{schemaVersion:2;shipping:{policyVersion:"shipping-v1";serviceId:"usps-ground-advantage-v1";serviceName:"USPS Ground Advantage";amountCents:number;currency:"USD";merchandiseSubtotalCents:number;discountCents:number;merchandiseSubtotalAfterDiscountCents:number;freeShippingThresholdCents:10000;itemQuantityForRate:number;destination:{countryCode:"US";region:string;eligibility:"ELIGIBLE"}}};
export type CheckoutIntentSnapshot=CheckoutIntentSnapshotV1|CheckoutIntentSnapshotV2;

const lineKey=(variantId:string,designId?:string)=>JSON.stringify([variantId,designId??null]);
export function buildCheckoutIntentSnapshot(draft:OrderDraftDto,designs:Map<string,ValidatedDesign>):CheckoutIntentSnapshotV2{const p=draft.pricing,quantity=draft.items.reduce((sum,item)=>sum+item.quantity,0),after=p.subtotal.amountCents-p.discounts.total.amountCents,region=draft.shippingAddress.region;return{schemaVersion:2,customer:{...draft.customer},shippingAddress:{...draft.shippingAddress,region},billingAddress:{...draft.billingAddress},items:draft.items.map((item)=>{const design=item.designId?designs.get(item.designId):undefined;if(item.designId&&!design)throw new StripePaymentError("CART_CORRECTIONS_REQUIRED","A customized design could not be verified.",409);return{lineKey:lineKey(item.variantId,item.designId),productId:item.productId,variantId:item.variantId,...(item.designId?{designId:item.designId}:{}),sku:item.sku,productName:item.productName,variantDescription:`${item.color} / ${item.size}`,quantity:item.quantity,unitPriceCents:item.unitPrice.amountCents,lineTotalCents:item.lineSubtotal.amountCents,...(design?{designSnapshot:{designId:design.id,version:design.version,designHash:design.designHash,printSchemaVersion:design.configuration.printSchemaVersion,configuration:design.configuration,assets:design.assets.map((asset)=>({...asset}))}}:{})};}),pricing:{currency:"USD",subtotalCents:p.subtotal.amountCents,discountCents:p.discounts.total.amountCents,shippingCents:p.shipping.amount.amountCents,taxCents:p.tax.total.amountCents,totalCents:p.total.amountCents,shippingServiceId:p.shipping.serviceId},shipping:{policyVersion:"shipping-v1",serviceId:"usps-ground-advantage-v1",serviceName:"USPS Ground Advantage",amountCents:p.shipping.amount.amountCents,currency:"USD",merchandiseSubtotalCents:p.subtotal.amountCents,discountCents:p.discounts.total.amountCents,merchandiseSubtotalAfterDiscountCents:after,freeShippingThresholdCents:10000,itemQuantityForRate:quantity,destination:{countryCode:"US",region,eligibility:"ELIGIBLE"}},validatedAt:draft.validationTimestamp};}
function canonicalJson(value:unknown):string{if(value===undefined)return"null";if(value===null||typeof value!=="object")return JSON.stringify(value);if(Array.isArray(value))return`[${value.map(canonicalJson).join(",")}]`;return`{${Object.entries(value).filter(([,entry])=>entry!==undefined).sort(([left],[right])=>left<right?-1:left>right?1:0).map(([key,entry])=>`${JSON.stringify(key)}:${canonicalJson(entry)}`).join(",")}}`;}
export const hashCheckoutIntentSnapshot=(snapshot:CheckoutIntentSnapshot)=>createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
export function parseCheckoutIntentSnapshot(value:unknown):CheckoutIntentSnapshot{
  if(!value||typeof value!=="object")throw new StripePaymentError("PRICING_UNAVAILABLE","The checkout record is invalid.",503);
  const snapshot=value as CheckoutIntentSnapshot, pricing=snapshot.pricing;
  const validCents=(amount:unknown)=>Number.isSafeInteger(amount)&&(amount as number)>=0;
  const invalid=()=>{throw new StripePaymentError("PRICING_UNAVAILABLE","The checkout record is invalid.",503);};
  if((snapshot.schemaVersion!==1&&snapshot.schemaVersion!==2)||!Array.isArray(snapshot.items)||!snapshot.items.length||pricing?.currency!=="USD")invalid();
  if(!validCents(pricing.subtotalCents)||!validCents(pricing.discountCents)||!validCents(pricing.shippingCents)||!validCents(pricing.taxCents)||!validCents(pricing.totalCents))invalid();
  if(pricing.subtotalCents-pricing.discountCents+pricing.shippingCents+pricing.taxCents!==pricing.totalCents)invalid();
  if(snapshot.items.some((item)=>!item.productId||!item.variantId||!item.sku||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>99||!validCents(item.unitPriceCents)||!validCents(item.lineTotalCents)||item.lineTotalCents!==item.unitPriceCents*item.quantity))invalid();
  if(snapshot.schemaVersion===2){
    const s=snapshot.shipping;
    if(!s||s.policyVersion!=="shipping-v1"||s.serviceId!=="usps-ground-advantage-v1"||s.serviceName!=="USPS Ground Advantage"||s.currency!=="USD"||s.amountCents!==pricing.shippingCents||s.merchandiseSubtotalCents!==pricing.subtotalCents||s.discountCents!==pricing.discountCents||s.merchandiseSubtotalAfterDiscountCents!==pricing.subtotalCents-pricing.discountCents||s.merchandiseSubtotalAfterDiscountCents<0||s.freeShippingThresholdCents!==10000||!Number.isInteger(s.itemQuantityForRate)||s.itemQuantityForRate!==snapshot.items.reduce((sum,item)=>sum+item.quantity,0)||s.destination?.countryCode!=="US"||!s.destination.region||s.destination.eligibility!=="ELIGIBLE")invalid();
  }
  return snapshot;
}
export function newCheckoutIntentIdentity(snapshotHash:string){const id=randomUUID(),correlationId=`checkout-${randomUUID()}`,idempotencyKey=`stripe-checkout-${createHash("sha256").update(`${id}:${snapshotHash}`).digest("hex")}`;return{id,correlationId,idempotencyKey,idempotencyKeyHash:createHash("sha256").update(idempotencyKey).digest("hex")};}
export const checkoutSnapshotJson=(snapshot:CheckoutIntentSnapshot)=>snapshot as unknown as Prisma.InputJsonValue;
