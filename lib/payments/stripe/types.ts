import type { BillingAddressInput, CheckoutAddressDto, CheckoutCartItemDto, CheckoutCorrectionDto, CheckoutCustomerDto, OrderDraftDto, PricingSummaryDto } from "../../checkout/types.ts";

export type StripeSandboxRequest={customer:CheckoutCustomerDto;shippingAddress:CheckoutAddressDto;billingAddress:BillingAddressInput;cart:{items:Array<{variantId:string;quantity:number}>};discountCodes:string[];shippingSelection?:{serviceId:string}};
export type StripeCheckoutInput={correlationId:string;currency:"usd";customerEmail:string;shippingAddress:CheckoutAddressDto;items:Array<{productId:string;variantId:string;sku:string;productName:string;variantDescription:string;quantity:number;unitAmountCents:number}>;subtotalCents:number;discountCents:number;shippingCents:number;taxCents:number;totalCents:number};
export type StripeGateway={createCheckout(input:StripeCheckoutInput,options:{idempotencyKey:string;siteUrl:string}):Promise<{url:string|null}>};
export type StripeSandboxConfig={enabled:true;mode:"sandbox";secretKey:string;siteUrl:string};
export type StripeCartValidation={items:CheckoutCartItemDto[];corrections:CheckoutCorrectionDto[];validatedAt:string};
export type StripePaymentDependencies={config:()=>StripeSandboxConfig;validateCart:(items:StripeSandboxRequest["cart"]["items"])=>Promise<StripeCartValidation>;gateway:StripeGateway;now?:()=>Date};
export type StripeSandboxPricing={pricing:PricingSummaryDto;notice:string};
export type StripeDraftProjection={draft:OrderDraftDto;stripeInput:StripeCheckoutInput};

