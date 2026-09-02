import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { guestOrderRepository } from "@/lib/customer/orders/repository";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };
const validOrderId = (value: string) => /^[A-Za-z0-9_-]{8,128}$/.test(value);
const validToken = (value: string) => /^[A-Za-z0-9_-]{40,100}$/.test(value);
const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

export default async function GuestOrderPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ token?: string }> }) {
  const { orderId } = await params;
  const { token } = await searchParams;
  if (!validOrderId(orderId) || !token || !validToken(token)) notFound();
  const order = await guestOrderRepository.detail(orderId, token);
  if (!order) notFound();
  return <div className="shell page-wrap auth-page"><section className="auth-card"><p className="eyebrow">Guest order</p><h1>Order #{order.orderNumber}</h1><p>{order.status} · {order.fulfillmentStatus}</p><h2>Items</h2><ul>{order.items.map((item) => <li key={item.id}>{item.productName} · {item.variantDescription} · Quantity {item.quantity} · {money(item.lineTotalCents, order.currency)}</li>)}</ul><p><strong>Total: {money(order.totals.totalCents, order.currency)}</strong></p><p>This private link is available for a limited time. Create an account or contact support if you need help after it expires.</p><Link className="button button-light" href="/products">Continue shopping</Link></section></div>;
}
