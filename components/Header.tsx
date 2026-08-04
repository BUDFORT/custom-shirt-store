"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCart } from "./CartProvider";

export function Header() {
  const { count, hydrated } = useCart();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); menuButton.current?.focus(); } };
    document.addEventListener("keydown", onKeyDown); return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
  return <><div className="announcement">FREE US SHIPPING ON ORDERS OVER $100 <span aria-hidden="true">—</span> DROP 01 AVAILABLE NOW</div><header className="site-header"><div className="shell nav"><Link className="logo" href="/" onClick={close} aria-label="THREAD FORM home">THREAD<span aria-hidden="true">/</span>FORM</Link><button ref={menuButton} className="menu-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="primary-navigation">{open ? "Close menu" : "Menu"}</button><nav id="primary-navigation" aria-label="Primary" className={open ? "nav-links open" : "nav-links"}><Link href="/products" onClick={close}>Shop</Link><Link href="/about" onClick={close}>About</Link><Link href="/contact" onClick={close}>Contact</Link></nav><Link className="cart-link" href="/cart" aria-label={`Cart, ${hydrated ? count : 0} ${count === 1 ? "item" : "items"}`}>Cart <span aria-hidden="true">{hydrated ? count : 0}</span></Link></div></header></>;
}
