import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publishDomainEvent } from "../lib/domain-events.ts";

test("publishes typed events with stable idempotency key", async () => {
  let captured: unknown;
  const database = { domainEvent: { create: async (args: unknown) => { captured = args; } } } as never;
  await publishDomainEvent(database, { eventKey: "order-paid:order-1", eventType: "order.paid", aggregateType: "Order", aggregateId: "order-1", payload: { orderId: "order-1", orderNumber: "TF-1" } });
  assert.deepEqual((captured as { data: { eventKey: string; eventType: string } }).data, { eventKey: "order-paid:order-1", eventType: "order.paid", aggregateType: "Order", aggregateId: "order-1", payload: { orderId: "order-1", orderNumber: "TF-1" }, occurredAt: undefined });
});

test("domain event contract is server-only, durable, and has no executor", async () => {
  const source = await readFile(new URL("../lib/domain-events.ts", import.meta.url), "utf8");
  assert.match(source, /server-only/);
  assert.match(source, /eventKey/);
  assert.match(source, /domainEvent\.create/);
  assert.doesNotMatch(source, /setTimeout|automation|fetch\(/);
});
