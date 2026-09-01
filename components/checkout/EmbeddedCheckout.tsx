"use client";

import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useMemo, useState } from "react";

const publishableKey=process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY??"";
const stripePromise=publishableKey?loadStripe(publishableKey):null;

type Request={cart:{cartId:string;cartRevision:number;items:Array<{lineId:string;variantId:string;designId?:string;quantity:number}>}};
export function EmbeddedStripeCheckout({request,onRetry}:{request:Request;onRetry:()=>void}){const[error,setError]=useState("");const options=useMemo(()=>({fetchClientSecret:async()=>{const response=await fetch("/api/payments/stripe/embedded-session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request),cache:"no-store"});const body=await response.json().catch(()=>null) as {clientSecret?:unknown;error?:{message?:unknown}}|null;if(!response.ok||typeof body?.clientSecret!=="string"){const message=typeof body?.error?.message==="string"?body.error.message:"Checkout is temporarily unavailable. Please try again.";setError(message);throw new Error(message);}return body.clientSecret;}}),[request]);
if(!stripePromise)return <section className="checkout-blocking-error" role="alert"><strong>Checkout configuration is unavailable.</strong><span>Stripe’s publishable key has not been configured.</span></section>;
if(error)return <section className="checkout-blocking-error" role="alert"><strong>Checkout could not be started.</strong><span>{error}</span><button className="button button-dark" type="button" onClick={onRetry}>Try again</button></section>;
return <section className="checkout-embedded" aria-label="Secure checkout"><p role="status">Loading secure checkout…</p><EmbeddedCheckoutProvider stripe={stripePromise} options={options}><EmbeddedCheckout /></EmbeddedCheckoutProvider></section>;
}
