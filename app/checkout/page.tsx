import type { Metadata } from "next";import { CheckoutForm } from "@/components/checkout/CheckoutForm";import { getCurrentCustomer } from "@/lib/customer-auth/session";
export const metadata:Metadata={title:"Checkout",description:"Review your order, shipping, tax, and payment details."};
export default async function CheckoutPage(){const customer=await getCurrentCustomer();return <div className="shell page-wrap"><CheckoutForm prefill={customer?{email:customer.email,firstName:customer.firstName??"",lastName:customer.lastName??""}:undefined}/></div>;}
