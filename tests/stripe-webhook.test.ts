import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { readFileSync } from "node:fs";
import { createWebhookService } from "../lib/payments/stripe/webhook-service.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";
import type { VerifiedStripeCheckout } from "../lib/payments/stripe/webhook-types.ts";

const payload=JSON.stringify({id:"evt_test",object:"event",type:"checkout.session.completed",livemode:false,data:{object:{id:"cs_test"}}});
const secret="whsec_test_signing_secret";
const verified:VerifiedStripeCheckout={stripeEventId:"evt",stripeCheckoutSessionId:"cs",stripePaymentIntentId:"pi",eventType:"checkout.session.completed",currency:"USD",customer:{email:"a@b.com",name:"A"},shippingAddress:{recipient:"A",line1:"1",city:"C",region:"R",postalCode:"1",countryCode:"US"},billingAddress:{recipient:"A",line1:"1",city:"C",region:"R",postalCode:"1",countryCode:"US"},items:[],subtotalCents:0,discountCents:0,shippingCents:0,taxCents:0,totalCents:0,paidAt:new Date(),providerCreatedAt:new Date(),intentMetadata:{}};

test("official Stripe signatures verify and tampering is rejected",()=>{const stripe=new Stripe("sk_test_offline"),signature=Stripe.webhooks.generateTestHeaderString({payload,secret});assert.equal(stripe.webhooks.constructEvent(payload,signature,secret).id,"evt_test");assert.throws(()=>stripe.webhooks.constructEvent(`${payload}x`,signature,secret));assert.match(readFileSync(new URL("../lib/payments/stripe/webhook.ts",import.meta.url),"utf8"),/webhooks\.constructEvent/);});
test("unknown events are ignored",async()=>{let called=false;const service=createWebhookService({verify:()=>({type:"customer.created"}) as Stripe.Event,retrieveVerifiedCheckout:async()=>{throw new Error();}},{processVerifiedPayment:async()=>{called=true;return{status:"review_required",paymentRecordId:"p"};}});assert.deepEqual(await service.handle("body","signature"),{status:"ignored"});assert.equal(called,false);});
test("invalid signatures stop processing",async()=>{const service=createWebhookService({verify:()=>{throw new StripePaymentError("INVALID_REQUEST","Invalid Stripe webhook signature.",400);},retrieveVerifiedCheckout:async()=>verified},{processVerifiedPayment:async()=>({status:"processed",paymentRecordId:"p"})});await assert.rejects(()=>service.handle("tampered","bad"),(error:unknown)=>error instanceof StripePaymentError&&error.status===400);});
test("completed events are retrieved before reconciliation",async()=>{let retrieved=false;const service=createWebhookService({verify:()=>({type:"checkout.session.completed"}) as Stripe.Event,retrieveVerifiedCheckout:async()=>{retrieved=true;return verified;}},{processVerifiedPayment:async(input)=>{assert.equal(retrieved,true);assert.equal(input.stripeCheckoutSessionId,"cs");return{status:"processed",paymentRecordId:"p",orderId:"o"};}});assert.equal((await service.handle("body","signature")).status,"processed");});
