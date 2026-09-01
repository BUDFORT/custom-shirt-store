import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentCustomer } from "@/lib/customer-auth/require-current-customer";
import { customerOrderHistoryRepository } from "@/lib/customer/orders/repository";

export const metadata: Metadata = { title: "Order details", description: "View the details and progress of an order." };

const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const validOrderId = (value: string) => /^[A-Za-z0-9_-]{8,128}$/.test(value);

export default async function CustomerOrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!validOrderId(orderId)) notFound();
  const customer = await requireCurrentCustomer(`/account/login?callbackUrl=${encodeURIComponent(`/account/orders/${orderId}`)}`);
  const order = await customerOrderHistoryRepository.detail(orderId, customer.id);
  if (!order) notFound();

  const shipping = order.shipping;
  return <div className="shell page-wrap auth-page"><section className="auth-card"><p className="eyebrow">Customer account</p><h1>Order #{order.orderNumber}</h1><p>{order.status} · {order.fulfillmentStatus} · Placed {new Date(order.createdAt).toLocaleDateString()}</p>
    <h2>Items</h2><ul>{order.items.map((item) => <li key={item.id}>{item.productName} · {item.variantDescription} · Quantity {item.quantity} · {money(item.lineTotalCents, order.currency)}</li>)}</ul><p><strong>Total: {money(order.totals.totalCents, order.currency)}</strong></p>
    {shipping ? <><h2>Shipping</h2><p>{shipping.serviceName ?? "Shipping method to be confirmed"}<br />{shipping.recipient}<br />{shipping.line1}{shipping.line2 ? <><br />{shipping.line2}</> : null}<br />{shipping.city}, {shipping.region} {shipping.postalCode}<br />{shipping.countryCode}</p></> : null}
    {order.shipments.length ? <><h2>Tracking</h2><ul>{order.shipments.map((shipment) => <li key={`${shipment.carrier}-${shipment.trackingNumber}`}><strong>{shipment.carrier}</strong>: {shipment.trackingUrl ? <a href={shipment.trackingUrl} target="_blank" rel="noreferrer">{shipment.trackingNumber}</a> : shipment.trackingNumber} <small>Shipped {new Date(shipment.shippedAt).toLocaleDateString()}</small></li>)}</ul></> : null}
    <h2>Order timeline</h2><ol>{order.timeline.map((event, index) => <li key={`${event.kind}-${event.occurredAt}-${index}`}><strong>{event.title}</strong><br />{event.detail}<br /><small>{new Date(event.occurredAt).toLocaleString()}</small></li>)}</ol>
    <div className="auth-actions"><Link className="button" href="/account/orders">Back to orders</Link><Link className="button button-light" href="/products">Continue shopping</Link></div>
  </section></div>;
}
