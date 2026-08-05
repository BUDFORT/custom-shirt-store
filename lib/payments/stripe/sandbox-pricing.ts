import { checkedAdd, usd } from "../../checkout/pricing/money.ts";
import type { CheckoutAddressDto, CheckoutCartItemDto, PricingSummaryDto } from "../../checkout/types.ts";
import { StripePaymentError } from "./errors.ts";

export const SANDBOX_SHIPPING_SERVICE_ID="stripe-sandbox-standard";
export const SANDBOX_FREE_SHIPPING_THRESHOLD_CENTS=10_000;
export const SANDBOX_FLAT_SHIPPING_CENTS=800;
export function calculateStripeSandboxPricing(input:{items:CheckoutCartItemDto[];shippingAddress:CheckoutAddressDto;discountCodes:string[];requestedShippingServiceId?:string}):PricingSummaryDto{if(input.shippingAddress.countryCode!=="US")throw new StripePaymentError("ADDRESS_UNSUPPORTED","Stripe sandbox shipping supports US addresses only.",422);if(input.discountCodes.length)throw new StripePaymentError("DISCOUNT_UNSUPPORTED","Discount codes are not supported in Stripe sandbox checkout.",422);if(input.requestedShippingServiceId&&input.requestedShippingServiceId!==SANDBOX_SHIPPING_SERVICE_ID)throw new StripePaymentError("SHIPPING_UNAVAILABLE","The requested sandbox shipping service is unavailable.",422);const subtotal=input.items.reduce((sum,item)=>checkedAdd(sum,item.lineSubtotal.amountCents),0);const shipping=subtotal>=SANDBOX_FREE_SHIPPING_THRESHOLD_CENTS?0:SANDBOX_FLAT_SHIPPING_CENTS;const total=checkedAdd(subtotal,shipping);return{subtotal:usd(subtotal),discounts:{lines:[],total:usd(0)},shipping:{serviceId:SANDBOX_SHIPPING_SERVICE_ID,serviceName:shipping===0?"Stripe Sandbox Standard — Free over $100":"Stripe Sandbox Standard — $8 flat rate",amount:usd(shipping)},tax:{status:"NOT_REQUIRED",lines:[],total:usd(0)},total:usd(total)};}

