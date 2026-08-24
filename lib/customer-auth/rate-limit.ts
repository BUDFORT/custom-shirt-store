import { CustomerAuthError } from "./errors.ts";

type Entry = { count: number; resetAt: number };
const attempts = new Map<string, Entry>();

function keyFor(scope: "register" | "login", request: Request, identity: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim() || "local";
  return `${scope}:${ip}:${identity}`;
}

export function enforceCustomerAuthRateLimit(
  scope: "register" | "login",
  request: Request,
  identity: string,
  now = Date.now(),
) {
  const windowMs = 60_000;
  const limit = scope === "register" ? 4 : 8;
  const key = keyFor(scope, request, identity);
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (current.count >= limit) throw new CustomerAuthError("RATE_LIMITED", "Too many attempts. Please try again later.", 429);
  current.count += 1;
}

export function resetCustomerAuthRateLimits() {
  attempts.clear();
}
