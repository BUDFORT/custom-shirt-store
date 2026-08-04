"use client";
import { useId, useState } from "react";
import Link from "next/link";
import type { Product } from "@/lib/products";
import { MAX_ITEM_QUANTITY } from "@/lib/cart";
import { useCart } from "./CartProvider";

export function ProductOptions({ product }: { product: Product }) {
  const [color, setColor] = useState(product.colors[0]?.name ?? "");
  const [size, setSize] = useState(product.sizes[2] ?? product.sizes[0] ?? "");
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const { addItem } = useCart();
  const statusId = useId();
  const submit = () => {
    if (!color || !product.colors.some((item) => item.name === color)) return setMessage("Choose an available color.");
    if (!size || !product.sizes.includes(size)) return setMessage("Choose an available size.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) return setMessage(`Quantity must be between 1 and ${MAX_ITEM_QUANTITY}.`);
    setMessage(addItem(product, color, size, quantity) ? `${quantity} ${product.name}, ${color}, size ${size}, added to cart.` : "This selection could not be added. Please review your options.");
  };
  return <div className="options">
    <fieldset><legend>Color <span>{color}</span></legend><div className="swatches">{product.colors.map((item) => <button key={item.name} type="button" aria-label={`${item.name}${color === item.name ? ", selected" : ""}`} aria-pressed={color === item.name} onClick={() => { setColor(item.name); setMessage(""); }} style={{ background: item.hex }} />)}</div></fieldset>
    <fieldset><legend>Size <span className="fit-note">Relaxed fit</span></legend><div className="sizes">{product.sizes.map((item) => <button key={item} type="button" aria-pressed={size === item} className={size === item ? "selected" : ""} onClick={() => { setSize(item); setMessage(""); }}>{item}</button>)}</div></fieldset>
    <div className="purchase-row"><div className="quantity" role="group" aria-label="Quantity"><button type="button" disabled={quantity === 1} onClick={() => setQuantity((current) => Math.max(1, current - 1))} aria-label="Decrease quantity">−</button><output aria-live="off" aria-label={`Quantity ${quantity}`}>{quantity}</output><button type="button" disabled={quantity === MAX_ITEM_QUANTITY} onClick={() => setQuantity((current) => Math.min(MAX_ITEM_QUANTITY, current + 1))} aria-label="Increase quantity">+</button></div><button className="button button-dark add-button" type="button" onClick={submit} aria-describedby={statusId}>Add to cart</button></div>
    <Link className="button customize-button" href={`/customize/${product.slug}?color=${encodeURIComponent(color)}&size=${encodeURIComponent(size)}`}>Preview customizer <span aria-hidden="true">→</span></Link>
    <p className="customizer-disclaimer">Preview only: artwork upload, live editing, and purchasing customized designs are not available yet.</p>
    <p id={statusId} className="option-status" role="status" aria-live="polite">{message}</p>
  </div>;
}
