import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cartPage = readFileSync(new URL("../app/cart/page.tsx", import.meta.url), "utf8");

test("checkout readiness uses existing authoritative cart state", () => {
  assert.match(cartPage, /correction\.kind !== "MIGRATED"/);
  assert.match(
    cartPage,
    /hydrated\s*&&\s*count > 0\s*&&\s*!busy\s*&&\s*availabilityVerified\s*&&\s*!maintenance\s*&&\s*warning\.length === 0\s*&&\s*!hasBlockingCorrections/,
  );
});

test("ready checkout is a keyboard-accessible Next.js link to checkout", () => {
  assert.match(cartPage, /<Link className="button button-dark" href="\/checkout">/);
  assert.match(cartPage, />\s*Continue to checkout\s*<\/Link>/);
});

test("blocked checkout is a genuinely disabled described button", () => {
  assert.match(cartPage, /<button[\s\S]*?type="button"[\s\S]*?disabled[\s\S]*?aria-describedby=\{CHECKOUT_MESSAGE_ID\}/);
  assert.doesNotMatch(cartPage, /aria-disabled/);
});

test("all blocked-state messages are customer safe and ordered", () => {
  const checking = cartPage.indexOf("Checking cart availability…");
  const empty = cartPage.indexOf("Your cart is empty.");
  const unverified = cartPage.indexOf(
    "Checkout is temporarily unavailable while availability is unverified.",
  );
  const corrections = cartPage.indexOf("Resolve the cart updates above before continuing.");
  assert.ok(checking > -1 && checking < empty);
  assert.ok(empty < unverified);
  assert.ok(unverified < corrections);
});

test("low stock does not independently block checkout", () => {
  assert.doesNotMatch(cartPage, /stockStatus\s*===\s*"LOW_STOCK"/);
  assert.doesNotMatch(cartPage, /maximumQuantity[^\n]*checkoutReady/);
});

test("checkout entry neither mutates the cart nor prepares checkout", () => {
  const checkoutControl = cartPage.slice(
    cartPage.indexOf("const checkoutControl"),
    cartPage.indexOf("if (!hydrated)"),
  );
  assert.doesNotMatch(checkoutControl, /onClick|removeItem|updateQuantity|acceptMaximum|dismissCorrection/);
  assert.doesNotMatch(cartPage, /api\/checkout\/prepare|prepareCheckout|fetch\s*\(/);
});

