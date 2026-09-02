import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL??="postgresql://user:password@localhost:5432/cx4a_authority_test";
const { markOrderCreated,markPaymentReceived,markReviewRequired,markSessionCreated }=await import("../lib/payments/stripe/checkout-intent-transitions.ts");

type Row={id:string;status:string;stripeCheckoutSessionId:string|null;stripeCheckoutSessionExpiresAt:Date|null;paymentRecord?:{order:{id:string}|null}|null};
function transitionDb(initial:Row){let row={...initial};const matches=(where:Record<string,unknown>)=>{
  if(where.id!==row.id)return false;
  if("stripeCheckoutSessionId" in where&&where.stripeCheckoutSessionId===null&&row.stripeCheckoutSessionId!==null)return false;
  const status=where.status as string|{in?:string[]}|undefined;
  if(typeof status==="string")return row.status===status;
  return !status?.in||status.in.includes(row.status);
};return{database:{checkoutIntent:{updateMany:async({where,data}:{where:Record<string,unknown>;data:Partial<Row>})=>{if(!matches(where))return{count:0};row={...row,...data};return{count:1};},findUnique:async({where}:{where:{id:string}})=>where.id===row.id?row:null}},row:()=>row};}

test("SESSION_CREATED persists Stripe session id and authoritative expiry",async()=>{const expiresAt=new Date("2026-08-26T12:30:00Z"),state=transitionDb({id:"ci_1",status:"CREATED",stripeCheckoutSessionId:null,stripeCheckoutSessionExpiresAt:null});await markSessionCreated(state.database as never,{id:"ci_1",stripeCheckoutSessionId:"cs_test_1",stripeCheckoutSessionExpiresAt:expiresAt});assert.equal(state.row().status,"SESSION_CREATED");assert.equal(state.row().stripeCheckoutSessionId,"cs_test_1");assert.deepEqual(state.row().stripeCheckoutSessionExpiresAt,expiresAt);});
test("PAYMENT_RECEIVED does not downgrade ORDER_CREATED replay",async()=>{const state=transitionDb({id:"ci_1",status:"ORDER_CREATED",stripeCheckoutSessionId:"cs_test_1",stripeCheckoutSessionExpiresAt:null,paymentRecord:{order:{id:"order-1"}}});await markPaymentReceived(state.database as never,"ci_1");assert.equal(state.row().status,"ORDER_CREATED");});
test("ORDER_CREATED is idempotent only when a durable order exists",async()=>{const state=transitionDb({id:"ci_1",status:"ORDER_CREATED",stripeCheckoutSessionId:"cs_test_1",stripeCheckoutSessionExpiresAt:null,paymentRecord:{order:{id:"order-1"}}});await markOrderCreated(state.database as never,"ci_1");assert.equal(state.row().status,"ORDER_CREATED");const broken=transitionDb({id:"ci_2",status:"ORDER_CREATED",stripeCheckoutSessionId:"cs_test_2",stripeCheckoutSessionExpiresAt:null,paymentRecord:{order:null}});await assert.rejects(()=>markOrderCreated(broken.database as never,"ci_2"),/Invalid CheckoutIntent transition ORDER_CREATED -> ORDER_CREATED/);});
test("REVIEW_REQUIRED is terminal for session-created transition",async()=>{const state=transitionDb({id:"ci_1",status:"PAYMENT_RECEIVED",stripeCheckoutSessionId:"cs_test_1",stripeCheckoutSessionExpiresAt:null});await markReviewRequired(state.database as never,"ci_1");assert.equal(state.row().status,"REVIEW_REQUIRED");await assert.rejects(()=>markSessionCreated(state.database as never,{id:"ci_1",stripeCheckoutSessionId:"cs_test_1",stripeCheckoutSessionExpiresAt:null}),/Invalid CheckoutIntent transition REVIEW_REQUIRED -> SESSION_CREATED/);});
test("migration is additive and performs no historical backfill",()=>{const sql=readFileSync(new URL("../prisma/migrations/20260826090000_cx4a_checkout_intent_authority/migration.sql",import.meta.url),"utf8");assert.match(sql,/ADD COLUMN "customerId" TEXT/);assert.match(sql,/ADD COLUMN "stripeCheckoutSessionExpiresAt" TIMESTAMP\(3\)/);assert.match(sql,/ADD VALUE 'ORDER_CREATED'/);assert.match(sql,/ADD VALUE 'REVIEW_REQUIRED'/);assert.doesNotMatch(sql,/^\s*UPDATE\s/mi);});
test("CheckoutIntentStatus preserves historical values and adds only CX4-A terminal states",()=>{const schema=readFileSync(new URL("../prisma/schema.prisma",import.meta.url),"utf8"),match=schema.match(/enum CheckoutIntentStatus \{([\s\S]*?)\}/);assert.ok(match);const values=match[1].trim().split(/\s+/);assert.deepEqual(values,["CREATED","SESSION_CREATED","PAYMENT_RECEIVED","EXPIRED","CANCELLED","SESSION_CREATION_FAILED","ORDER_CREATED","REVIEW_REQUIRED"]);assert.equal(values.includes("PAYMENT_PENDING"),false);});
