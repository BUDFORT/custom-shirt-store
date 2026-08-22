import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { prisma } from "../lib/prisma.ts";
import type { AdminPrincipal } from "../lib/admin/auth/types.ts";
import { AdminAuthError } from "../lib/admin/auth/errors.ts";
import { CONTROLLED_PRODUCTION_METHOD_CODES } from "../lib/production-methods/types.ts";
import { assignProductionMethodsToProduct, archiveProductionMethod, createProductionMethod, getProductProductionMethodsAdmin, unassignProductionMethodFromProduct } from "../lib/production-methods/admin.ts";

const principal: AdminPrincipal = { subject: "operator", role: "ADMIN", sessionId: "session", expiresAt: new Date(Date.now() + 60_000).toISOString(), csrfToken: "csrf" };

test("production methods use a controlled vocabulary", () => {
  assert.ok(CONTROLLED_PRODUCTION_METHOD_CODES.includes("PRINTED_PACKAGING"));
  assert.equal(new Set(CONTROLLED_PRODUCTION_METHOD_CODES).size, CONTROLLED_PRODUCTION_METHOD_CODES.length);
});

test("production method repository is server-only and bounded", async () => {
  const source = await readFile(new URL("../lib/production-methods/repository.ts", import.meta.url), "utf8");
  assert.match(source, /server-only/);
  assert.match(source, /take:100/);
  assert.match(source, /take:50/);
  assert.doesNotMatch(source, /productFamily/);
});

test("production method assignment persists, deduplicates, and rejects archived methods", async () => {
  const product = await prisma.product.findFirst({ select: { id: true } });
  assert.ok(product, "expected at least one product");

  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const methodA = await createProductionMethod(principal, { code: `PM1_A_${suffix}`, name: `PM1 Test A ${suffix}` });
  const methodB = await createProductionMethod(principal, { code: `PM1_B_${suffix}`, name: `PM1 Test B ${suffix}` });
  const archived = await createProductionMethod(principal, { code: `PM1_C_${suffix}`, name: `PM1 Test C ${suffix}` });

  try {
    await assignProductionMethodsToProduct(principal, product.id, [methodA.id]);
    let details = await getProductProductionMethodsAdmin(product.id);
    assert.ok(details);
    assert.ok(details.assigned.some((row) => row.id === methodA.id));

    await assignProductionMethodsToProduct(principal, product.id, [methodA.id]);
    details = await getProductProductionMethodsAdmin(product.id);
    assert.ok(details);
    assert.equal(details.assigned.filter((row) => row.id === methodA.id).length, 1);

    await assignProductionMethodsToProduct(principal, product.id, [methodB.id]);
    details = await getProductProductionMethodsAdmin(product.id);
    assert.ok(details);
    assert.ok(details.assigned.some((row) => row.id === methodB.id));

    await unassignProductionMethodFromProduct(principal, product.id, methodA.id);
    details = await getProductProductionMethodsAdmin(product.id);
    assert.ok(details);
    assert.equal(details.assigned.some((row) => row.id === methodA.id), false);
    assert.equal(details.assigned.some((row) => row.id === methodB.id), true);

    await archiveProductionMethod(principal, archived.id, 1);
    await assert.rejects(() => assignProductionMethodsToProduct(principal, product.id, [archived.id]), (error: unknown) => error instanceof AdminAuthError && error.code === "CONFLICT");
  } finally {
    await unassignProductionMethodFromProduct(principal, product.id, methodB.id).catch(() => {});
    await prisma.productProductionMethod.deleteMany({ where: { productionMethodId: { in: [methodA.id, methodB.id, archived.id] } } }).catch(() => {});
    await prisma.productionMethod.deleteMany({ where: { id: { in: [methodA.id, methodB.id, archived.id] } } }).catch(() => {});
  }
});

test("duplicate production method code is sanitized and does not create a second row", async () => {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const code = `PM1_DUP_${suffix}`;
  const first = await createProductionMethod(principal, { code, name: `Duplicate Test ${suffix}` });
  try {
    await assert.rejects(() => createProductionMethod(principal, { code, name: `Duplicate Test 2 ${suffix}` }), (error: unknown) => error instanceof AdminAuthError && error.code === "DUPLICATE_CODE" && error.message.includes("already exists"));
    assert.equal(first.code, code.toUpperCase());
  } finally {
    await prisma.productionMethod.deleteMany({ where: { id: first.id } }).catch(() => {});
  }
});
