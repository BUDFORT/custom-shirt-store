"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { parseConfirmationResult, type ConfirmationResult } from "@/lib/checkout/confirmation";
import { useCart } from "@/components/CartProvider";

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

const confirmationLog = (event: string, details: Record<string, unknown>) => {
  if (process.env.NODE_ENV !== "production") console.info(event, JSON.stringify(details));
};

export default function ConfirmationClient({ sessionId }: { sessionId: string }) {
  const { clearPurchased, hydrated } = useCart();
  const [result, setResult] = useState<ConfirmationResult>({ status: "PROCESSING" });
  const [timedOut, setTimedOut] = useState(false);
  const lastObservedStatusRef = useRef<ConfirmationResult["status"]>("PROCESSING");

  useEffect(() => {
    if (!hydrated) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();

    const confirm = async () => {
      try {
        const response = await fetch("/api/checkout/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
          cache: "no-store",
        });
        const body: unknown = await response.json();
        const next = parseConfirmationResult(body);

        if (stopped) return;
        confirmationLog("CONFIRMATION_RECOVERY_RESPONSE", {
          sessionId,
          httpStatus: response.status,
          status: next.status,
          hasOrder: "order" in next,
          hydrated,
          purchasedCartId: next.status === "ORDER_CONFIRMED" ? next.purchasedCart?.cartId ?? null : null,
          purchasedCartRevision: next.status === "ORDER_CONFIRMED" ? next.purchasedCart?.cartRevision ?? null : null,
          purchasedLineIds: next.status === "ORDER_CONFIRMED" ? next.purchasedCart?.lines.map((line) => line.lineId) ?? [] : [],
          response: next,
        });
        if (lastObservedStatusRef.current !== next.status) {
          confirmationLog("CONFIRMATION_STATE_TRANSITION", {
            from: lastObservedStatusRef.current,
            to: next.status,
          });
          lastObservedStatusRef.current = next.status;
        }
        setResult(next);
        if (next.status === "ORDER_CONFIRMED" && next.purchasedCart) {
          confirmationLog("CONFIRMATION_CLEAR_PURCHASED_CALL", {
            status: next.status,
            hydrated,
            purchasedCartId: next.purchasedCart.cartId,
            purchasedCartRevision: next.purchasedCart.cartRevision,
            purchasedLineIds: next.purchasedCart.lines.map((line) => line.lineId),
          });
          clearPurchased(next.purchasedCart);
        }
        if (next.status === "ORDER_CONFIRMED" || next.status === "PAID_ORDER_READY") {
          setTimedOut(false);
          return;
        }
        if (next.status === "FAILED" || next.status === "PAYMENT_NOT_CONFIRMED" || next.status === "ORDER_REQUIRES_REVIEW" || next.status === "INVALID_SESSION") return;
        if (Date.now() - started < 60000) timer = setTimeout(confirm, 2000);
        else setTimedOut(true);
      } catch (error) {
        if (process.env.NODE_ENV !== "production") console.error("CONFIRMATION_RECOVERY_ERROR", error);
        if (stopped) return;
        if (Date.now() - started < 60000) timer = setTimeout(confirm, 2000);
        else setTimedOut(true);
      }
    };

    void confirm();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, clearPurchased, hydrated]);

  useEffect(() => {
    confirmationLog("CONFIRMATION_RENDER", { status: result.status });
  }, [result.status]);

  const orderDate = useMemo(
    () => (result.status === "ORDER_CONFIRMED" || result.status === "PAID_ORDER_READY" ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(result.order.createdAt)) : null),
    [result],
  );

  if (result.status === "ORDER_CONFIRMED" || result.status === "PAID_ORDER_READY") {
    const order = result.order;
    return (
      <main className="shell page-wrap stripe-return-page">
        <p className="eyebrow">Thank you for your order</p>
        <h1>Order Confirmation</h1>
        <p>Your order is confirmed.</p>
        <section aria-labelledby="order-title">
          <h2 id="order-title">Order #{order.orderNumber}</h2>
          {orderDate && <p>Placed {orderDate}</p>}
          <p role="status">Payment: Paid</p>
        </section>
        <section aria-labelledby="items-title">
          <h2 id="items-title">Order summary</h2>
          {order.items.map((item) => (
            <div key={`${item.productVariantId}-${item.designId ?? "standard"}`}>
              <strong>{item.productNameSnapshot}</strong>
              <p>{item.variantDescriptionSnapshot} · Quantity {item.quantity}{item.designId && " · Customized"}</p>
              <p>{money(item.lineTotalCents, order.currency)}</p>
            </div>
          ))}
        </section>
        <section aria-labelledby="shipping-title">
          <h2 id="shipping-title">Shipping</h2>
          <p>{order.shippingServiceName ?? "Standard shipping"}</p>
          <p>{order.shippingAddress.city}, {order.shippingAddress.region} {order.shippingAddress.postalCode}, {order.shippingAddress.countryCode}</p>
        </section>
        <section aria-labelledby="totals-title">
          <h2 id="totals-title">Totals</h2>
          <p>Subtotal: {money(order.subtotalCents, order.currency)}</p>
          <p>Shipping: {money(order.shippingCents, order.currency)}</p>
          <p>Tax: {money(order.taxCents, order.currency)}</p>
          <p><strong>Total: {money(order.totalCents, order.currency)}</strong></p>
        </section>
        <section aria-labelledby="next-title">
          <h2 id="next-title">Next steps</h2>
          <p>Your order has been received and will move into production.</p>
        </section>
        <div>
          <Link className="button button-dark" href="/">Continue Shopping</Link>
          {order.customerId && <Link className="text-link" href="/account">My Account</Link>}
        </div>
      </main>
    );
  }

  if (result.status === "ORDER_REQUIRES_REVIEW") {
    return (
      <main className="shell page-wrap stripe-return-page">
        <h1>Your payment was received</h1>
        <p>Your order is being reviewed before production.</p>
        <Link className="button button-dark" href="/">Continue Shopping</Link>
      </main>
    );
  }

  if (result.status === "FAILED" || result.status === "PAYMENT_NOT_CONFIRMED" || result.status === "INVALID_SESSION") {
    return (
      <main className="shell page-wrap stripe-return-page">
        <h1>We couldn’t complete your payment</h1>
        <p>Your cart is still available.</p>
        <Link className="button button-dark" href="/checkout">Return to checkout</Link>
      </main>
    );
  }

  return (
    <main className="shell page-wrap stripe-return-page">
      <h1>Finalizing your order...</h1>
      <p role="status" aria-live="polite">
        {timedOut ? "Your payment is being processed. Your order will appear here once confirmation is complete." : "Please keep this page open while we confirm your order."}
      </p>
      <Link className="text-link" href="/cart">Return to cart</Link>
    </main>
  );
}
