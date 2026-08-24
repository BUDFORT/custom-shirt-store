import "server-only";
import { prisma } from "../prisma.ts";
import { normalizeCustomerEmail, verifyCustomerPassword } from "./password.ts";
import { enforceCustomerAuthRateLimit } from "./rate-limit.ts";
import { CustomerAuthError } from "./errors.ts";

export async function authenticateCustomerCredentials(input: { email: string; password: string }, request: Request) {
  const email = normalizeCustomerEmail(input.email);
  enforceCustomerAuthRateLimit("login", request, email);
  const user = await prisma.user.findUnique({ where: { email }, include: { password: true } });
  if (!user?.password?.passwordHash) throw new CustomerAuthError("INVALID_CREDENTIALS", "Email or password was not recognized.", 401);
  const valid = await verifyCustomerPassword(input.password, user.password.passwordHash);
  if (!valid) throw new CustomerAuthError("INVALID_CREDENTIALS", "Email or password was not recognized.", 401);
  return { id: user.id, email: user.email ?? email, name: user.name ?? undefined };
}
