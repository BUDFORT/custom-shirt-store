import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard repository uses bounded, verified-order aggregates", async () => {
  const source = await readFile(new URL("../lib/admin/dashboard/repository.ts", import.meta.url), "utf8");
  assert.match(source, /durableOrderPaymentRecordWhere/);
  assert.match(source, /fulfillableOrderPaymentRecordWhere/);
  assert.match(source, /take:\s*5/);
  assert.match(source, /order\.aggregate/);
  assert.match(source, /inventory\.count/);
});

test("dashboard route authorizes before repository access", async () => {
  const source = await readFile(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
  assert.ok(source.indexOf("await requireAdmin()") < source.indexOf("adminDashboardRepository.summary"));
  assert.match(source, /href="\/admin\/catalog"/);
  assert.match(source, /href="\/admin\/customization\/templates"/);
});
