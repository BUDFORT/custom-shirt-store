import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "../lib/generated/prisma/client.ts";
import { createOrderService } from "../lib/payments/stripe/order-service.ts";
import type { VerifiedStripeCheckout } from "../lib/payments/stripe/webhook-types.ts";

const checkout=(overrides:Partial<VerifiedStripeCheckout>={}):VerifiedStripeCheckout=>({
  stripeEventId:"evt_test_1",stripeCheckoutSessionId:"cs_test_1",stripePaymentIntentId:"pi_test_1",eventType:"checkout.session.completed",currency:"USD",
  customer:{email:"buyer@example.com",name:"Ada Buyer"},
  shippingAddress:{recipient:"Ada Buyer",line1:"1 Main",city:"Brooklyn",region:"NY",postalCode:"11201",countryCode:"US"},
  billingAddress:{recipient:"Ada Buyer",line1:"1 Main",city:"Brooklyn",region:"NY",postalCode:"11201",countryCode:"US"},
  items:[{productId:"p1",variantId:"v1",sku:"SKU-1",productName:"Core Tee",variantDescription:"Ink / M",unitPriceCents:4800,quantity:2,lineTotalCents:9600}],
  subtotalCents:9600,discountCents:0,shippingCents:800,taxCents:0,totalCents:10400,paidAt:new Date("2026-08-05T12:00:00Z"),...overrides,
});

function database(options:{failEvent?:boolean}={}){
  const state={inventory:5,orders:[] as Record<string,unknown>[],events:[] as Record<string,unknown>[],items:[] as Record<string,unknown>[],addresses:[] as Record<string,unknown>[]};
  const orderFind=(args:Record<string,unknown>)=>{const text=JSON.stringify(args);return Promise.resolve(state.orders.find((order)=>text.includes(String(order.stripeCheckoutSessionId))||text.includes(String(order.stripeEventId)))??null);};
  const client={
    order:{findFirst:orderFind},
    $transaction:async(work:(tx:unknown)=>Promise<unknown>)=>{
      const snapshot=structuredClone(state);let addressId=0;
      const tx={
        paymentEvent:{
          findFirst:async(args:Record<string,unknown>)=>{const text=JSON.stringify(args);const event=state.events.find((entry)=>text.includes(String(entry.stripeEventId))||text.includes(String(entry.stripeCheckoutSessionId)));if(!event)return null;const order=state.orders.find((entry)=>entry.id===event.orderId)!;return{order:{id:order.id,orderNumber:order.orderNumber}};},
          create:async({data}:{data:Record<string,unknown>})=>{if(options.failEvent)throw new Error("event write failed");state.events.push(data);return data;},
        },
        order:{findFirst:orderFind,create:async({data}:{data:Record<string,unknown>})=>{const created={...data,id:`o${state.orders.length+1}`,orderNumber:String(data.orderNumber)};state.orders.push(created);return{id:created.id,orderNumber:created.orderNumber};}},
        productVariant:{findMany:async()=>[{id:"v1",sku:"SKU-1",priceCents:4800,status:"ACTIVE",product:{id:"p1",name:"Core Tee",status:"ACTIVE"},inventory:{quantity:state.inventory}}]},
        inventory:{updateMany:async({data}:{data:{quantity:{decrement:number}}})=>{const amount=data.quantity.decrement;if(state.inventory<amount)return{count:0};state.inventory-=amount;return{count:1};}},
        address:{create:async({data}:{data:Record<string,unknown>})=>{const created={...data,id:`a${++addressId}`};state.addresses.push(created);return created;}},
        orderItem:{createMany:async({data}:{data:Record<string,unknown>[]})=>{state.items.push(...data);return{count:data.length};}},
      };
      try{return await work(tx);}catch(error){Object.assign(state,snapshot);throw error;}
    },
  };
  return{state,client:client as unknown as PrismaClient};
}

test("verified checkout creates PAID order and decrements inventory transactionally",async()=>{const db=database();const result=await createOrderService(db.client).createPaidOrder(checkout());assert.equal(result.status,"processed");assert.equal(db.state.inventory,3);assert.equal(db.state.orders[0].status,"PAID");assert.equal(db.state.items.length,1);assert.equal(db.state.events.length,1);});
test("duplicate event and duplicate session do not create or decrement twice",async()=>{const db=database();const service=createOrderService(db.client);await service.createPaidOrder(checkout());const eventDuplicate=await service.createPaidOrder(checkout());const sessionDuplicate=await service.createPaidOrder(checkout({stripeEventId:"evt_test_2"}));assert.equal(eventDuplicate.status,"duplicate");assert.equal(sessionDuplicate.status,"duplicate");assert.equal(db.state.inventory,3);assert.equal(db.state.orders.length,1);});
test("transaction rollback restores inventory and all records on failure",async()=>{const db=database({failEvent:true});await assert.rejects(()=>createOrderService(db.client).createPaidOrder(checkout()));assert.equal(db.state.inventory,5);assert.equal(db.state.orders.length,0);assert.equal(db.state.items.length,0);assert.equal(db.state.addresses.length,0);});
test("insufficient inventory creates nothing",async()=>{const db=database();db.state.inventory=1;await assert.rejects(()=>createOrderService(db.client).createPaidOrder(checkout()));assert.equal(db.state.inventory,1);assert.equal(db.state.orders.length,0);});
