import "server-only";

export type StripeCollectedCheckoutSnapshot=Readonly<{
  email:string;
  name:string|null;
  phone:string|null;
  stripeCustomerId:string|null;
  shippingAddress:Readonly<{recipient:string;line1:string;line2?:string;city:string;region:string;postalCode:string;countryCode:string}>|null;
  billingAddress:Readonly<{recipient:string;line1:string;line2?:string;city:string;region:string;postalCode:string;countryCode:string}>|null;
  collectedAt:string;
}>;

export function stripeCollectedCheckoutSnapshot(input:StripeCollectedCheckoutSnapshot){
  if(!input.email||!input.collectedAt)throw new Error("Stripe-collected checkout facts are incomplete.");
  return Object.freeze({...input,shippingAddress:input.shippingAddress?Object.freeze({...input.shippingAddress}):null,billingAddress:input.billingAddress?Object.freeze({...input.billingAddress}):null});
}
