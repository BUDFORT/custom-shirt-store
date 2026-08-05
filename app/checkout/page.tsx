import type { Metadata } from "next";import { CheckoutForm } from "@/components/checkout/CheckoutForm";
export const metadata:Metadata={title:"Checkout preview",description:"Prepare a non-payment checkout preview with current inventory and pricing."};
export default function CheckoutPage(){return <div className="shell page-wrap"><CheckoutForm/></div>;}
