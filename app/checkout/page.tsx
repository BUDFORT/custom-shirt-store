import type { Metadata } from "next";import { CheckoutForm } from "@/components/checkout/CheckoutForm";
export const metadata:Metadata={title:"Checkout",description:"Review your order, shipping, tax, and payment details."};
export default function CheckoutPage(){return <div className="shell page-wrap"><CheckoutForm/></div>;}
