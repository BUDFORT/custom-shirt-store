import { expect, test, type Page } from "@playwright/test";
import "dotenv/config";

const enabled = process.env.RUN_CUSTOMIZED_PURCHASE_E2E === "1";
const isolatedDatabase = process.env.E2E_DATABASE_URL;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" fill="#111"/><circle cx="20" cy="20" r="12" fill="#fff"/></svg>`;

function requireConfiguredHarness() {
  if (!isolatedDatabase) throw new Error("E2E_DATABASE_URL is required and must point to an isolated, migrated, seeded database.");
  if (!/e2e|test/i.test(new URL(isolatedDatabase).pathname)) throw new Error("E2E_DATABASE_URL must identify an isolated test database.");
}

async function openCustomizer(page: Page) {
  await page.goto("/customize/heavyweight-core-tee?color=Bone&size=M");
  await expect(page.locator('.customizer-app[aria-busy="false"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Left Chest" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Center Front" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Full Front" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Back|Sleeve)$/ })).toHaveCount(0);
}

async function uploadSvg(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({ name: "slice-a.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
  await expect(page.getByText(/slice-a\.svg added/i)).toBeVisible();
  await expect(page.locator("[data-layer-id]")).toHaveCount(1);
}

async function upperCanvasBox(page: Page) {
  const canvas = page.getByTestId("fabric-print-area").locator("canvas.upper-canvas");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Fabric upper canvas has no bounding box.");
  return box;
}

test.describe("customizer Slice A Fabric control smoke", () => {
  test.skip(!enabled, "Set RUN_CUSTOMIZED_PURCHASE_E2E=1 with E2E_DATABASE_URL to run this stateful suite.");
  test.beforeAll(requireConfiguredHarness);

  test("renders SVG and keeps direct transforms domain-history driven", async ({ page }) => {
    const runtimeErrors: string[] = [];
    page.on("console", (message) => { if (message.type() === "error") runtimeErrors.push(message.text()); });
    page.on("pageerror", (error) => runtimeErrors.push(error.message));

    await openCustomizer(page);
    await uploadSvg(page);
    let canvas = await upperCanvasBox(page);

    // The upload starts at 58% centered placement. All pointer input is relative to the actual upper canvas.
    await page.getByRole("button", { name: /1\. slice-a\.svg/ }).click();
    await expect(page.getByRole("checkbox", { name: "Lock" })).toBeVisible();
    canvas = await upperCanvasBox(page);
    const center = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + canvas.width * 0.1, center.y + canvas.height * 0.08, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Redo", exact: true }).click();

    for (const control of ["Left", "Center X", "Right", "Top", "Center Y", "Bottom", "Center"]) await page.getByRole("button", { name: control, exact: true }).click();

    await page.getByLabel("Layer controls").getByRole("button", { name: "Duplicate", exact: true }).click();
    await expect(page.locator("[data-layer-id]")).toHaveCount(2);
    for (const control of ["To back", "Backward", "Forward", "To front"]) await page.getByRole("button", { name: control, exact: true }).first().click();

    await page.getByRole("checkbox", { name: "Lock" }).check();
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + canvas.width * 0.1, center.y, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("checkbox", { name: "Lock" }).uncheck();

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Control+D");
    await expect(page.locator("[data-layer-id]")).toHaveCount(3);
    await page.keyboard.press("Delete");
    await expect(page.locator("[data-layer-id]")).toHaveCount(2);
    await page.getByRole("textbox", { name: "Name" }).focus();
    await page.keyboard.press("ArrowRight");

    expect(runtimeErrors).toEqual([]);
  });
});
