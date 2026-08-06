"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useCart } from "@/components/CartProvider";
import { ProductVisual } from "@/components/ProductVisual";
import { formatCatalogPrice } from "@/lib/catalog/types";
import { cartTotal, MAX_ITEM_QUANTITY } from "@/lib/cart";

const CHECKOUT_MESSAGE_ID = "cart-checkout-status";

export default function CartPage() {
  const {
    items,
    count,
    updateQuantity,
    removeItem,
    hydrated,
    busy,
    availabilityVerified,
    maintenance,
    warning,
    corrections,
    revalidate,
    acceptMaximum,
    dismissCorrection,
  } = useCart();

  useEffect(() => {
    if (hydrated) void revalidate();
  }, [hydrated, revalidate]);

  const subtotal = cartTotal(items);
  const hasBlockingCorrections = corrections.some(
    (correction) => correction.kind !== "MIGRATED",
  );
  const checkoutReady =
    hydrated &&
    count > 0 &&
    !busy &&
    availabilityVerified &&
    !maintenance &&
    warning.length === 0 &&
    !hasBlockingCorrections;
  const checkoutBlockedMessage =
    !hydrated || busy
      ? "Checking cart availability…"
      : count === 0
        ? "Your cart is empty."
        : maintenance || warning.length > 0 || !availabilityVerified
          ? "Checkout is temporarily unavailable while availability is unverified."
          : hasBlockingCorrections
            ? "Resolve the cart updates above before continuing."
            : "";

  const checkoutControl = checkoutReady ? (
    <Link className="button button-dark" href="/checkout">
      Continue to checkout
    </Link>
  ) : (
    <button
      className="button button-dark"
      type="button"
      disabled
      aria-describedby={CHECKOUT_MESSAGE_ID}
    >
      Continue to checkout
    </button>
  );

  if (!hydrated) {
    return (
      <main className="shell page-wrap cart-page" aria-busy="true">
        <p>Loading your cart…</p>
        <div className="cart-checkout-pending">
          {checkoutControl}
          <p id={CHECKOUT_MESSAGE_ID}>{checkoutBlockedMessage}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="shell page-wrap cart-page" aria-busy={busy}>
      <header className="page-header compact">
        <p className="eyebrow">Your selection</p>
        <h1>
          Cart <sup aria-label={`${count} items`}>{count}</sup>
        </h1>
      </header>

      {warning && (
        <div className="cart-warning" role="alert">
          <strong>{warning}</strong>
          <button type="button" onClick={() => void revalidate()} disabled={busy}>
            Try again
          </button>
        </div>
      )}

      {corrections.length > 0 && (
        <section className="cart-corrections" aria-labelledby="cart-corrections-title">
          <h2 id="cart-corrections-title">Cart updates</h2>
          <ul>
            {corrections.map((correction) => {
              const unavailableItem =
                correction.kind === "UNAVAILABLE" &&
                items.some((item) => item.id === correction.id);
              return (
                <li key={`${correction.id}-${correction.kind}`}>
                  <span>{correction.message}</span>
                  {correction.kind === "INSUFFICIENT_INVENTORY" &&
                  correction.maximumQuantity ? (
                    <button type="button" onClick={() => acceptMaximum(correction.id)}>
                      Use quantity {correction.maximumQuantity}
                    </button>
                  ) : unavailableItem ? (
                    <button type="button" onClick={() => removeItem(correction.id)}>
                      Remove item
                    </button>
                  ) : (
                    <button type="button" onClick={() => dismissCorrection(correction.id)}>
                      Acknowledge
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {items.length === 0 ? (
        <section className="empty-cart" aria-labelledby="empty-cart-title">
          <h2 id="empty-cart-title">Your rotation is empty.</h2>
          <p>Start with one great tee.</p>
          <Link href="/products" className="button button-dark">
            Shop the collection
          </Link>
          <div className="cart-checkout-empty">
            {checkoutControl}
            <p id={CHECKOUT_MESSAGE_ID}>{checkoutBlockedMessage}</p>
          </div>
        </section>
      ) : (
        <div className="cart-layout">
          <section className="cart-items" aria-label="Cart items">
            {items.map((item) => {
              const correction = corrections.find((entry) => entry.id === item.id);
              const unavailable = correction?.kind === "UNAVAILABLE";
              return (
                <article
                  className={`cart-item${unavailable ? " cart-item-unavailable" : ""}`}
                  key={item.id}
                >
                  <Link
                    href={`/products/${item.product.slug}`}
                    aria-label={`View ${item.product.name}`}
                  >
                    <ProductVisual product={item.product} />
                  </Link>
                  <div className="cart-item-info">
                    <div>
                      <p className="eyebrow">{item.product.category}</p>
                      <h2>{item.product.name}</h2>
                      <p>
                        {item.color} / {item.size} · SKU {item.sku}
                      </p>
                      {item.designId && <p className="cart-design-label">Customized · Design {item.designId.slice(-8)}</p>}
                      {correction && (
                        <p
                          className="cart-row-message"
                          role={unavailable ? "alert" : "status"}
                        >
                          {correction.message}
                        </p>
                      )}
                    </div>
                    <div className="cart-item-actions">
                      <div
                        className="quantity"
                        role="group"
                        aria-label={`Quantity for ${item.product.name}, ${item.color}, size ${item.size}`}
                      >
                        <button
                          type="button"
                          disabled={item.quantity === 1 || busy}
                          onClick={() => void updateQuantity(item.id, item.quantity - 1)}
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <output aria-label={`Quantity ${item.quantity}`}>{item.quantity}</output>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            !availabilityVerified ||
                            unavailable ||
                            item.quantity === MAX_ITEM_QUANTITY ||
                            item.quantity >= item.maximumQuantity
                          }
                          onClick={() => void updateQuantity(item.id, item.quantity + 1)}
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        className="remove"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove ${item.product.name}, ${item.color}, size ${item.size} from cart`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <strong
                    aria-label={`${item.product.name} line total ${formatCatalogPrice(item.unitPriceCents * item.quantity)}`}
                  >
                    {formatCatalogPrice(item.unitPriceCents * item.quantity)}
                  </strong>
                </article>
              );
            })}
          </section>

          <aside className="order-summary" aria-labelledby="order-summary-heading">
            <h2 id="order-summary-heading" className="eyebrow">
              Order summary
            </h2>
            <div>
              <span>Subtotal</span>
              <strong aria-live="polite">{formatCatalogPrice(subtotal)}</strong>
            </div>
            <div>
              <span>Shipping</span>
              <span>{subtotal >= 10000 ? "Free" : "Calculated later"}</span>
            </div>
            <div className="summary-total">
              <span>Total</span>
              <strong>{formatCatalogPrice(subtotal)}</strong>
            </div>
            {checkoutControl}
            {!checkoutReady && <p id={CHECKOUT_MESSAGE_ID}>{checkoutBlockedMessage}</p>}
          </aside>
        </div>
      )}
    </main>
  );
}
