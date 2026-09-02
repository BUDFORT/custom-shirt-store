import test from "node:test";
import assert from "node:assert/strict";
import { resetCustomerAuthRateLimits, enforceCustomerAuthRateLimit } from "../lib/customer-auth/rate-limit.ts";
import { CustomerAuthError } from "../lib/customer-auth/errors.ts";

const databaseEnabled = Boolean(process.env.DATABASE_URL);
const request = (ip = "127.0.0.1") => new Request("http://localhost", { headers: { "x-forwarded-for": ip } });

test("registration limiter allows initial attempts and blocks the threshold", () => {
  resetCustomerAuthRateLimits(); const req = request("127.0.0.2");
  for (let i = 0; i < 4; i += 1) enforceCustomerAuthRateLimit("register", req, "person@example.com", 100);
  assert.throws(() => enforceCustomerAuthRateLimit("register", req, "person@example.com", 100), (error) => error instanceof CustomerAuthError && error.status === 429);
});
test("login limiter blocks repeated attempts and resets independently", () => {
  resetCustomerAuthRateLimits(); const req = request("127.0.0.3");
  for (let i = 0; i < 8; i += 1) enforceCustomerAuthRateLimit("login", req, "person@example.com", 100);
  assert.throws(() => enforceCustomerAuthRateLimit("login", req, "person@example.com", 100), (error) => error instanceof CustomerAuthError && error.status === 429);
  assert.doesNotThrow(() => enforceCustomerAuthRateLimit("login", req, "person@example.com", 61_101));
});
test("credential login rejects limited requests before password verification", { skip: !databaseEnabled }, async () => {
  const [{ prisma }, { authenticateCustomerCredentials }, { hashCustomerPassword }] = await Promise.all([import("../lib/prisma.ts"), import("../lib/customer-auth/login.ts"), import("../lib/customer-auth/password.ts")]);
  resetCustomerAuthRateLimits(); const email = `rate-limit-${Date.now()}@example.com`, passwordHash = await hashCustomerPassword("correct horse battery staple");
  await prisma.customer.create({ data: { email } }); const user = await prisma.user.create({ data: { email, customer: { connect: { email } }, password: { create: { passwordHash } } } });
  try { const limited = request("127.0.0.4"); for (let i = 0; i < 8; i += 1) await authenticateCustomerCredentials({ email, password: "wrong" }, limited).catch(() => null); await assert.rejects(() => authenticateCustomerCredentials({ email, password: "wrong" }, limited), (error) => error instanceof CustomerAuthError && error.status === 429); assert.equal((await authenticateCustomerCredentials({ email, password: "correct horse battery staple" }, request("127.0.0.5"))).id, user.id); } finally { await prisma.passwordCredential.delete({ where: { userId: user.id } }); await prisma.user.delete({ where: { id: user.id } }); await prisma.customer.delete({ where: { email } }); }
});
test("registration creates no account when blocked by limiter", { skip: !databaseEnabled }, async () => {
  const { prisma } = await import("../lib/prisma.ts"); resetCustomerAuthRateLimits(); const email = `blocked-${Date.now()}@example.com`, req = request("127.0.0.6");
  for (let i = 0; i < 4; i += 1) enforceCustomerAuthRateLimit("register", req, email, 100); assert.throws(() => enforceCustomerAuthRateLimit("register", req, email, 100), (error) => error instanceof CustomerAuthError && error.status === 429); assert.equal(await prisma.user.findUnique({ where: { email } }), null); assert.equal(await prisma.customer.findUnique({ where: { email } }), null);
});
