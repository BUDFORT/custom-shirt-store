"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/products";
import { addCartItem, CART_STORAGE_KEY, createCartItem, parseCart, serializeCart, updateCartItemQuantity, type CartItem } from "@/lib/cart";

type CartContextValue = {
  items: CartItem[]; count: number; hydrated: boolean;
  addItem: (product: Product, color: string, size: string, quantity: number) => boolean;
  updateQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
};
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => { queueMicrotask(() => { setItems(parseCart(localStorage.getItem(CART_STORAGE_KEY))); setHydrated(true); }); }, []);
  useEffect(() => { if (hydrated) { try { localStorage.setItem(CART_STORAGE_KEY, serializeCart(items)); } catch {} } }, [items, hydrated]);

  const addItem = useCallback((product: Product, color: string, size: string, quantity: number) => {
    if (!createCartItem(product, color, size, quantity)) return false;
    setItems((current) => addCartItem(current, product, color, size, quantity) ?? current);
    return true;
  }, []);
  const updateQuantity = useCallback((id: string, quantity: number) => {
    setItems((current) => updateCartItemQuantity(current, id, quantity) ?? current);
  }, []);
  const removeItem = useCallback((id: string) => setItems((current) => current.filter((item) => item.id !== id)), []);
  const value = useMemo(() => ({ items, count: items.reduce((sum, item) => sum + item.quantity, 0), addItem, updateQuantity, removeItem, hydrated }), [items, addItem, updateQuantity, removeItem, hydrated]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() { const value = useContext(CartContext); if (!value) throw new Error("useCart must be used within CartProvider"); return value; }
