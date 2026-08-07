import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic="force-dynamic";
type PaymentState={kind:"confirmed";orderNumber:string}|{kind:"review"}|{kind:"pending"};
async function paymentState(sessionId:string|undefined):Promise<PaymentState>{
  if(!sessionId||!/^cs_test_[A-Za-z0-9_]{8,}$/.test(sessionId))return{kind:"pending"};
  try{
    const intent=await prisma.checkoutIntent.findUnique({where:{stripeCheckoutSessionId:sessionId},select:{paymentRecord:{select:{status:true,order:{select:{orderNumber:true}}}}}});
    if(intent?.paymentRecord?.status==="ORDER_CREATED"&&intent.paymentRecord.order)return{kind:"confirmed",orderNumber:intent.paymentRecord.order.orderNumber};
    if(intent?.paymentRecord&&["REVIEW_REQUIRED","REFUND_REQUIRED"].includes(intent.paymentRecord.status))return{kind:"review"};
    if(!intent){const legacy=await prisma.order.findFirst({where:{stripeCheckoutSessionId:sessionId,status:"PAID",paymentEvent:{isNot:null}},select:{orderNumber:true}});if(legacy)return{kind:"confirmed",orderNumber:legacy.orderNumber};}
    return{kind:"pending"};
  }catch{return{kind:"pending"};}
}
export default async function StripeSandboxSuccessPage({searchParams}:{searchParams:Promise<{session_id?:string}>}){const state=await paymentState((await searchParams).session_id);return <main className="shell page-wrap stripe-return-page"><p className="eyebrow">Stripe test mode</p>{state.kind==="confirmed"?<><h1>Verified test payment</h1><p>The signed Stripe webhook was verified and the test order was recorded.</p><p><strong>Order number:</strong> {state.orderNumber}</p><p>This remains a test-mode order and no live payment was collected.</p></>:state.kind==="review"?<><h1>Payment received</h1><p>Your test payment was verified, but the order needs a manual review before it can be accepted for fulfillment.</p><p>No action is required on this page. Store staff can see the payment in the secure admin area.</p></>:<><h1>Verification pending</h1><p>You returned from Stripe test checkout, but the query-string session ID is not proof of payment.</p><p>Payment verification is still processing or temporarily unavailable. An order number appears only after a signed Stripe webhook is verified and fulfillment reconciliation succeeds.</p></>}<div><Link className="button button-dark" href="/checkout">Return to checkout</Link><Link className="text-link" href="/cart">View cart</Link></div></main>;}
