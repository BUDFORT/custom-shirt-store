"use client";
import { useState } from "react";
import { createStripeSandboxSession } from "@/lib/payments/stripe/client";
import type { PrepareCheckoutRequest } from "@/lib/checkout/types";

export function StripeSandboxAction({ request }: { request: PrepareCheckoutRequest }) {
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  const start = async () => { if (pending) return; setPending(true); setError(""); try { const checkoutUrl = await createStripeSandboxSession(request); window.location.assign(checkoutUrl); } catch (problem) { setError(problem instanceof Error ? problem.message : "Payment is temporarily unavailable."); setPending(false); } };
  return <section className="stripe-sandbox-action" aria-labelledby="payment-title" aria-busy={pending}><p className="eyebrow">Payment</p><h3 id="payment-title">Secure payment</h3><p>You’ll continue to Stripe to complete your payment securely.</p>{error && <p className="stripe-sandbox-error" role="alert">{error}</p>}<button className="button button-dark" type="button" disabled={pending} onClick={() => void start()}>{pending ? "Opening secure payment…" : "Continue to payment"}</button></section>;
}
