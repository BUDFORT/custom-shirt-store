import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { AdminOrderDesigns } from "@/components/admin/AdminOrderDesigns";
import { FulfillmentTransitionForm } from "@/components/admin/FulfillmentTransitionForm";
import { ShipmentTrackingForm } from "@/components/admin/ShipmentTrackingForm";
import { requireAdmin } from "@/lib/admin/auth/authorize";
import { requireAdminPermission, ADMIN_PERMISSIONS } from "@/lib/admin/auth/permissions";
import { adminOrdersRepository } from "@/lib/admin/orders/repository";
import { fulfillmentLabel, nextFulfillmentStatus } from "@/lib/admin/orders/status";

export const metadata: Metadata = { title: "Order details" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const date = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Not available";

function Address({ value }: { value: { recipient: string; line1: string; line2: string | null; city: string; region: string; postalCode: string; countryCode: string } }) {
  return <address><span>{value.recipient}</span><span>{value.line1}</span>{value.line2 && <span>{value.line2}</span>}<span>{value.city}, {value.region} {value.postalCode}</span><span>{value.countryCode}</span></address>;
}

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const principal = await requireAdmin();
  requireAdminPermission(principal, ADMIN_PERMISSIONS.ORDERS_READ);
  const { orderId } = await params;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(orderId)) notFound();
  let order;
  try {
    order = await adminOrdersRepository.detail(orderId);
  } catch {
    return <div className="shell page-wrap"><p className="admin-alert" role="alert">Order details are temporarily unavailable.</p><Link className="text-link" href="/admin/orders">Return to orders</Link></div>;
  }
  if (!order) notFound();
  const next = nextFulfillmentStatus(order.fulfillmentStatus);
  return <div className="shell page-wrap admin-order-detail">
    <AdminBreadcrumbs crumbs={[{ href: "/admin", label: "Admin" }, { href: "/admin/orders", label: "Orders" }, { label: order.orderNumber }]} />
    <AdminPageHeader eyebrow="Verified order" title={order.orderNumber} description={`Created ${date(order.createdAt)}`} actions={<AdminLogoutButton csrfToken={principal.csrfToken}/>} />
    <section className="admin-summary-grid" aria-label="Order summary"><div><span>Payment</span><strong>{order.paymentStatus}</strong></div><div><span>Fulfillment</span><strong>{fulfillmentLabel(order.fulfillmentStatus)}</strong></div><div><span>Total</span><strong>{money(order.totals.totalCents, order.currency)}</strong></div><div><span>Items</span><strong>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</strong></div></section>
    <section className="admin-detail-section"><h2>Fulfillment action</h2><FulfillmentTransitionForm orderNumber={order.orderNumber} current={order.fulfillmentStatus} next={next} version={order.version} csrfToken={principal.csrfToken}/></section>
    {order.fulfillmentStatus === "SHIPPED" ? <section className="admin-detail-section"><h2>Add shipment tracking</h2><ShipmentTrackingForm orderNumber={order.orderNumber} version={order.version} csrfToken={principal.csrfToken}/></section> : null}
    <AdminOrderDesigns orderId={orderId}/>
    <section className="admin-detail-section"><h2>Ordered items</h2><div className="admin-table-wrap"><table className="admin-orders-table"><thead><tr><th>Item</th><th>SKU</th><th>Variant</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>{order.items.map((item) => <tr key={item.id}><td data-label="Item">{item.productName}</td><td data-label="SKU">{item.sku}</td><td data-label="Variant">{item.variantDescription}</td><td data-label="Quantity">{item.quantity}</td><td data-label="Unit price">{money(item.unitPriceCents, order.currency)}</td><td data-label="Line total">{money(item.lineTotalCents, order.currency)}</td></tr>)}</tbody></table></div></section>
    <div className="admin-detail-columns"><section className="admin-detail-section"><h2>Customer</h2><p>{order.customer.name ?? "Name unavailable"}<br/><a href={`mailto:${order.customer.email}`}>{order.customer.email}</a>{order.customer.phone && <><br/>{order.customer.phone}</>}</p></section><section className="admin-detail-section"><h2>Shipping address</h2><Address value={order.shippingAddress}/></section><section className="admin-detail-section"><h2>Billing address</h2>{order.billingAddress ? <Address value={order.billingAddress}/> : <p>Not available.</p>}</section></div>
    <section className="admin-detail-section"><h2>Shipping</h2><p><strong>{order.shipping.serviceName ?? "Historical shipping"}</strong><br/>Policy: {order.shipping.policyVersion ?? "Not recorded"}<br/>Destination: {order.shipping.destinationRegion ?? order.shippingAddress.region} / {order.shipping.destinationCountryCode ?? order.shippingAddress.countryCode}<br/>Merchandise after discount: {order.shipping.merchandiseSubtotalAfterDiscountCents === null ? "Not recorded" : money(order.shipping.merchandiseSubtotalAfterDiscountCents, order.currency)}</p></section>
    {order.shipments.length ? <section className="admin-detail-section"><h2>Shipment tracking</h2><ul>{order.shipments.map((shipment) => <li key={`${shipment.carrier}-${shipment.trackingNumber}`}><strong>{shipment.carrier}</strong>: {shipment.trackingUrl ? <a href={shipment.trackingUrl} target="_blank" rel="noreferrer">{shipment.trackingNumber}</a> : shipment.trackingNumber} · Shipped {date(shipment.shippedAt)}</li>)}</ul></section> : null}
    {order.tax.policyVersion && <section className="admin-detail-section"><h2>Tax</h2><p><strong>{order.tax.status ?? "Recorded"}</strong><br/>Policy: {order.tax.policyVersion}<br/>Provider: {order.tax.provider ?? "Not recorded"}<br/>Verified tax: {money(order.totals.taxCents, order.currency)}</p></section>}
    <section className="admin-detail-section"><h2>Pricing totals</h2><dl className="admin-totals"><div><dt>Subtotal</dt><dd>{money(order.totals.subtotalCents, order.currency)}</dd></div><div><dt>Discount</dt><dd>−{money(order.totals.discountCents, order.currency)}</dd></div><div><dt>Shipping</dt><dd>{money(order.totals.shippingCents, order.currency)}</dd></div><div><dt>Tax</dt><dd>{money(order.totals.taxCents, order.currency)}</dd></div><div><dt>Total</dt><dd>{money(order.totals.totalCents, order.currency)}</dd></div></dl></section>
    <section className="admin-detail-section"><h2>Order timeline</h2><ol className="admin-history"><li><strong>Payment verified</strong><span>{date(order.paymentVerification?.processedAt ?? order.placedAt)} · {order.paymentVerification?.eventType ?? "Verified payment event"}</span></li>{order.fulfillmentEvents.map((event, index) => <li key={`${event.orderVersion}-${index}`}><strong>{fulfillmentLabel(event.fromStatus)} → {fulfillmentLabel(event.toStatus)}</strong><span>{date(event.createdAt)} · Operator {event.actor} · Version {event.orderVersion}</span></li>)}</ol></section>
  </div>;
}
