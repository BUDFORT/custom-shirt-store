import type { Metadata } from "next";
import Link from "next/link";
import { requireCurrentCustomer } from "@/lib/customer-auth/require-current-customer";
import { customerOrderHistoryRepository } from "@/lib/customer/orders/repository";
import { OrderReorderAction } from "@/components/account/OrderReorderAction";

export const metadata: Metadata = { title: "Orders", description: "View your completed orders." };
const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

export default async function CustomerOrdersPage() {
  const customer = await requireCurrentCustomer("/account/login?callbackUrl=%2Faccount%2Forders");
  const orders = await customerOrderHistoryRepository.list(customer.id);
  return <div className="shell page-wrap auth-page"><section className="auth-card"><p className="eyebrow">Customer account</p><h1>Orders</h1>{orders.length ? <div className="saved-design-list">{orders.map((order) => <article key={order.id} className="saved-design-card"><div><h2><Link href={`/account/orders/${order.id}`}>Order #{order.orderNumber}</Link></h2><p>{new Date(order.createdAt).toLocaleDateString()} · {order.status} · {order.fulfillmentStatus}</p><ul>{order.items.map((item) => <li key={item.id}>{item.productName} · {item.variantDescription} · Quantity {item.quantity}</li>)}</ul><p><strong>Total: {money(order.totals.totalCents, order.currency)}</strong></p><Link className="button button-light" href={`/account/orders/${order.id}`}>View order</Link> <OrderReorderAction orderId={order.id} /></div></article>)}</div> : <p className="admin-empty">No completed orders yet.</p>}<div className="auth-actions"><Link className="button" href="/account">Back to account</Link><Link className="button button-light" href="/products">Continue shopping</Link></div></section></div>;
}
