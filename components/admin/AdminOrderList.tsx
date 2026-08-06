import Link from "next/link";
import type { AdminOrderListItemDto } from "@/lib/admin/orders/types";
import { fulfillmentLabel } from "@/lib/admin/orders/status";

const money = (cents:number,currency:string) => new Intl.NumberFormat("en-US",{style:"currency",currency}).format(cents/100);
const date = (value:string) => new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));

export function AdminOrderList({orders}:{orders:AdminOrderListItemDto[]}) {
  if (!orders.length) return <div className="admin-empty"><h2>No verified orders found</h2><p>Try changing the current filters.</p></div>;
  return <div className="admin-table-wrap"><table className="admin-orders-table"><caption className="sr-only">Verified orders</caption><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Payment</th><th>Fulfillment</th><th>Items</th><th>Total</th></tr></thead><tbody>{orders.map((order)=><tr className="admin-order-row" key={order.id}><td data-label="Order"><Link className="admin-order-row-link" href={`/admin/orders/${encodeURIComponent(order.id)}`} aria-label={`View order ${order.orderNumber}`}>{order.orderNumber}</Link></td><td data-label="Date">{date(order.placedAt??order.createdAt)}</td><td data-label="Customer"><strong>{order.customerName??"Name unavailable"}</strong><span>{order.email}</span></td><td data-label="Payment"><span className="admin-status">{order.paymentStatus}</span></td><td data-label="Fulfillment"><span className="admin-status">{fulfillmentLabel(order.fulfillmentStatus)}</span></td><td data-label="Items">{order.itemCount}</td><td data-label="Total">{money(order.totalCents,order.currency)}</td></tr>)}</tbody></table></div>;
}
