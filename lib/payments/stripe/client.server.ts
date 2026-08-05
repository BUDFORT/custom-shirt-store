import "server-only";
import Stripe from "stripe";
let client:Stripe|undefined;let activeKey="";
export function stripeServerClient(secretKey:string){if(!client||activeKey!==secretKey){client=new Stripe(secretKey);activeKey=secretKey;}return client;}

