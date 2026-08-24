"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCart } from "./CartProvider";
import { storeInfo } from "@/lib/store-info";

export function Header() {
  const { count, hydrated } = useCart();
  const { data: session } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); menuButton.current?.focus(); } };
    document.addEventListener("keydown", onKeyDown); return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
  const shopActive = pathname.startsWith("/products") || pathname.startsWith("/customize");
  const current = (href: string, section = false) => pathname === href ? "page" as const : section ? "location" as const : undefined;
    return <><div className="announcement">{storeInfo.shipping.announcement.toUpperCase()} <span aria-hidden="true">—</span> DROP 01 AVAILABLE NOW</div><header className="site-header"><div className="shell nav"><Link className="logo" href="/" onClick={close} aria-label="THREAD FORM home">THREAD<span aria-hidden="true">/</span>FORM</Link><button ref={menuButton} className="menu-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="primary-navigation">{open ? "Close menu" : "Menu"}</button><nav id="primary-navigation" aria-label="Primary" className={open ? "nav-links open" : "nav-links"}><Link href="/products" onClick={close} className={shopActive ? "active" : undefined} aria-current={current("/products", shopActive && pathname !== "/products")}>Shop</Link><Link href="/about" onClick={close} className={pathname === "/about" ? "active" : undefined} aria-current={current("/about")}>About</Link><Link href="/contact" onClick={close} className={pathname === "/contact" ? "active" : undefined} aria-current={current("/contact")}>Contact</Link><Link href={session?.user?.id ? "/account" : "/account/login"} onClick={close} className={pathname.startsWith("/account") ? "active" : undefined} aria-current={current("/account", pathname.startsWith("/account"))}>{session?.user?.id ? "My Account" : "Sign In / Account"}</Link></nav><Link className={`cart-link ${pathname === "/cart" ? "active" : ""}`} aria-current={current("/cart")} href="/cart" aria-label={`Cart, ${hydrated ? count : 0} ${count === 1 ? "item" : "items"}`}>Cart <span aria-hidden="true">{hydrated ? count : 0}</span></Link></div></header></>;
  }
