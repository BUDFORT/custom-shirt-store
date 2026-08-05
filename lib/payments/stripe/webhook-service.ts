import type Stripe from "stripe";
import type { WebhookResult } from "./webhook-types.ts";

export type WebhookGateway={verify(payload:string,signature:string):Stripe.Event;retrieveVerifiedCheckout(event:Stripe.Event):Promise<import("./webhook-types.ts").VerifiedStripeCheckout>};
export type PaidOrderService={createPaidOrder(input:import("./webhook-types.ts").VerifiedStripeCheckout):Promise<WebhookResult>};
export function createWebhookService(gateway:WebhookGateway,orders:PaidOrderService){return{async handle(payload:string,signature:string):Promise<WebhookResult>{const event=gateway.verify(payload,signature);if(event.type!=="checkout.session.completed")return{status:"ignored"};const checkout=await gateway.retrieveVerifiedCheckout(event);return orders.createPaidOrder(checkout);}};}

