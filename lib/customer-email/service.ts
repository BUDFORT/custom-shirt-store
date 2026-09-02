import "server-only";

// Snapshot metadata is deliberately storage-neutral. A future renderer may add
// an authenticated application URL; private R2 keys/URLs never enter email data.
export type OrderEmailItem = Readonly<{ productName: string; variantDescription: string; quantity: number; mockupSnapshot?: Readonly<{ alt: string; kind: "ORDER_OWNED_MOCKUP" }> }>;
export type OrderConfirmationEmail = Readonly<{ orderNumber: string; customerName: string | null; accessUrl: string; currency: string; totalCents: number; items: readonly OrderEmailItem[] }>;
export type TransactionalEmail = Readonly<{ to: string; subject: string; text: string; html: string; idempotencyKey: string }>;
export interface TransactionalEmailProvider { send(message: TransactionalEmail): Promise<void>; }

const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

export function orderConfirmationMessage(to: string, order: OrderConfirmationEmail): TransactionalEmail {
  const greeting = order.customerName ? `Hi ${order.customerName},` : "Hi,";
  const itemLines = order.items.map((item) => `${item.productName} · ${item.variantDescription} × ${item.quantity}`);
  return {
    to,
    subject: `Order #${order.orderNumber} confirmed`,
    idempotencyKey: `order-confirmation:${order.orderNumber}`,
    text: `${greeting}\n\nThanks for your order #${order.orderNumber}.\n\n${itemLines.join("\n")}\n\nTotal: ${money(order.totalCents, order.currency)}\n\nView your order: ${order.accessUrl}`,
    html: `<p>${escape(greeting)}</p><p>Thanks for your order <strong>#${escape(order.orderNumber)}</strong>.</p><ul>${order.items.map((item) => `<li>${escape(item.productName)} · ${escape(item.variantDescription)} × ${item.quantity}</li>`).join("")}</ul><p><strong>Total: ${escape(money(order.totalCents, order.currency))}</strong></p><p><a href="${escape(order.accessUrl)}">View your order</a></p>`,
  };
}

function config() {
  const provider = process.env.EMAIL_PROVIDER ?? "console";
  const from = process.env.EMAIL_FROM;
  if (process.env.NODE_ENV === "production" && (!from || provider === "console")) throw new Error("A non-console EMAIL_PROVIDER and EMAIL_FROM are required in production.");
  return { provider, from: from ?? "Threadform <orders@localhost>" };
}

export function transactionalEmailProvider(): TransactionalEmailProvider {
  const { provider, from } = config();
  if (provider === "console") return { async send(message) { console.info(JSON.stringify({ eventName: "transactional_email.console", to: message.to, subject: message.subject, idempotencyKey: message.idempotencyKey })); } };
  if (provider === "resend") {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is required when EMAIL_PROVIDER=resend.");
    return { async send(message) {
      const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": message.idempotencyKey }, body: JSON.stringify({ from, to: [message.to], subject: message.subject, html: message.html, text: message.text }) });
      if (!response.ok) throw new Error(`Email provider rejected the send (${response.status}).`);
    } };
  }
  throw new Error("Unsupported EMAIL_PROVIDER.");
}
