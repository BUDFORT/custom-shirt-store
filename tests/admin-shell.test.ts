import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin layout provides the shared shell menu and preserves login separation", async () => {
  const source = await readFile(new URL("../app/admin/layout.tsx", import.meta.url), "utf8");
  assert.match(source, /getAdminPrincipal/);
  assert.match(source, /AdminShellChrome/);
  assert.match(source, /Customization Templates/);
  assert.match(source, /Customization Assignments/);
  assert.match(source, /AdminShellChrome/);
});

test("admin shell menu is grouped, permission-aware, and real-link only", async () => {
  const source = await readFile(new URL("../components/admin/AdminShellChrome.tsx", import.meta.url), "utf8");
  assert.match(source, /aria-expanded/);
  assert.match(source, /Escape/);
  assert.match(source, /pathname !== "\/admin\/login"/);
  assert.match(source, /moduleLabelForPath/);
  assert.match(source, /role="menu"/);
  assert.match(source, /role="menuitem"/);
  assert.doesNotMatch(source, /Quotes|Proofing|Production Jobs|Finance|Reports|Automation|Settings/);
});

test("product workspace nav links only to implemented routes", async () => {
  const source = await readFile(new URL("../components/admin/AdminWorkspaceNav.tsx", import.meta.url), "utf8");
  assert.match(source, /\/admin\/catalog\/\$\{productId\}/);
  assert.match(source, /\/admin\/catalog\/\$\{productId\}\/images/);
  assert.match(source, /\/admin\/catalog\/\$\{productId\}\/production-methods/);
  assert.match(source, /\/admin\/customization\/assignments\?productId=/);
  assert.doesNotMatch(source, /variants/);
});
