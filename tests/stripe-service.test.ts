import test from "node:test";
import assert from "node:assert/strict";
import { createStripePaymentService } from "../lib/payments/stripe/service.ts";
import { StripePaymentError } from "../lib/payments/stripe/errors.ts";
import type { StripePaymentDependencies } from "../lib/payments/stripe/types.ts";
import { stripeRequest } from "./helpers/stripe-fixtures.ts";
import { validatedItem } from "./helpers/checkout-fixtures.ts";

const config=()=>({enabled:true as const,mode:"sandbox" as const,secretKey:"sk_test_x",siteUrl:"http://localhost:3000"});
function dependencies(overrides:Partial<StripePaymentDependencies>={}):StripePaymentDependencies{
  return{config,now:()=>new Date("2026-08-05T01:00:00Z"),validateCart:async()=>({items:[validatedItem(4800,2)],corrections:[],validatedAt:"2026-08-05T01:00:00Z"}),loadDesigns:async()=>new Map(),intentRepository:{create:async(input)=>({id:input.id}),linkSession:async()=>{},markSessionCreationFailed:async()=>{}},gateway:{createCheckout:async()=>({id:"cs_test_1",url:"https://checkout.stripe.com/c/pay/test"})},...overrides};
}

test("service persists an intent before Stripe and returns only the URL",async()=>{const calls:string[]=[];const service=createStripePaymentService(dependencies({intentRepository:{create:async(input)=>{calls.push("intent");assert.equal(input.snapshot.items[0].unitPriceCents,4800);return{id:input.id};},linkSession:async(_id,session)=>{calls.push(`link:${session}`);},markSessionCreationFailed:async()=>{}},gateway:{createCheckout:async(input,options)=>{calls.push("stripe");assert.equal(input.items[0].unitAmountCents,4800);assert.equal(options.checkoutIntent.snapshotVersion,2);return{id:"cs_test_1",url:"https://checkout.stripe.com/c/pay/test"};}}}));assert.deepEqual(await service.create(stripeRequest({customer:{email:"fresh@example.com",firstName:"A",lastName:"B"}})),{checkoutUrl:"https://checkout.stripe.com/c/pay/test"});assert.deepEqual(calls,["intent","stripe","link:cs_test_1"]);});

test("cart corrections stop intent persistence and Stripe",async()=>{let called=false;const service=createStripePaymentService(dependencies({validateCart:async()=>({items:[],corrections:[{variantId:"v1",code:"INSUFFICIENT_INVENTORY",message:"Only one remains."}],validatedAt:"now"}),intentRepository:{create:async()=>{called=true;return{id:"x"};},linkSession:async()=>{},markSessionCreationFailed:async()=>{}},gateway:{createCheckout:async()=>{called=true;return{id:"cs",url:null};}}}));await assert.rejects(()=>service.create(stripeRequest()),(error:unknown)=>error instanceof StripePaymentError&&error.status===409);assert.equal(called,false);});

test("Stripe failures are sanitized and mark the intent",async()=>{let failed=false;const service=createStripePaymentService(dependencies({intentRepository:{create:async(input)=>({id:input.id}),linkSession:async()=>{},markSessionCreationFailed:async()=>{failed=true;}},gateway:{createCheckout:async()=>{throw new Error("sk_test_secret provider internals");}}}));await assert.rejects(()=>service.create(stripeRequest()),(error:unknown)=>error instanceof StripePaymentError&&error.status===502&&!error.message.includes("secret"));assert.equal(failed,true);});
