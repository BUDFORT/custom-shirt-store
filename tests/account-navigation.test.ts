import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("/account exposes Orders, My Designs, and sign out", () => {
  const source = readFileSync("app/account/page.tsx", "utf8");
  assert.match(source, /href="\/account\/orders"/);
  assert.match(source, /href="\/account\/designs"/);
  assert.match(source, /Orders/);
  assert.match(source, /My Designs/);
  assert.match(source, /SignOutButton/);
  assert.doesNotMatch(source, /Reorder|Saved Addresses|Wishlist/);
});

test("/account/designs provides a back route to My Account", () => {
  const source = readFileSync("app/account/designs/page.tsx", "utf8");
  assert.match(source, /href="\/account"/);
  assert.match(source, /Back to account/);
  assert.match(source, /No saved designs yet\./);
});
