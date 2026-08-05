export type OrderAddressSnapshot={recipient:string;line1:string;line2?:string;city:string;region:string;postalCode:string;countryCode:string};
export type VerifiedStripeLine={productId:string;variantId:string;sku:string;productName:string;variantDescription:string;unitPriceCents:number;quantity:number;lineTotalCents:number};
export type VerifiedStripeCheckout={stripeEventId:string;stripeCheckoutSessionId:string;stripePaymentIntentId:string;eventType:"checkout.session.completed";currency:"USD";customer:{email:string;name:string;phone?:string};shippingAddress:OrderAddressSnapshot;billingAddress:OrderAddressSnapshot;items:VerifiedStripeLine[];subtotalCents:number;discountCents:number;shippingCents:number;taxCents:number;totalCents:number;paidAt:Date};
export type WebhookResult={status:"ignored"}|{status:"processed"|"duplicate";orderId:string;orderNumber:string};

