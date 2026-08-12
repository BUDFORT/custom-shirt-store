import { expect, test, type Page } from "@playwright/test";
import "dotenv/config";
import { createHash } from "node:crypto";

const enabled = process.env.RUN_CUSTOMIZED_PURCHASE_E2E === "1";
const isolatedDatabase = process.env.E2E_DATABASE_URL;
const hostedCheckout = process.env.E2E_STRIPE_HOSTED_UI === "1";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+7xvqswAAAABJRU5ErkJggg==", "base64");

function requireConfiguredHarness() {
  if (!isolatedDatabase) throw new Error("E2E_DATABASE_URL is required and must point to an isolated, migrated, seeded database.");
  if (!/e2e|test/i.test(new URL(isolatedDatabase).pathname)) throw new Error("E2E_DATABASE_URL must identify an isolated test database.");
}

async function completeHostedCheckout(page: Page) {
  // Stripe-hosted Checkout is deliberately optional: its markup and fraud checks are owned by Stripe.
  await page.getByRole("button", { name: /card/i }).click().catch(() => undefined);
  const frame = page.frameLocator('iframe[title*="Secure card payment input"]');
  await frame.getByPlaceholder(/card number/i).fill("4242424242424242");
  await frame.getByPlaceholder(/MM \/ YY/i).fill("1230");
  await frame.getByPlaceholder(/CVC/i).fill("123");
  await page.getByRole("button", { name: /pay|complete/i }).click();
  await page.waitForURL(/\/checkout\/success\?session_id=cs_test_/, { timeout: 45_000 });
}

async function chooseCustomizableProduct(page: Page) {
  await page.goto("/products");
  const candidates = page.locator('a[href^="/products/"]');
  const count = await candidates.count();
  for (let index = 0; index < count; index += 1) {
    const href = await candidates.nth(index).getAttribute("href");
    if (!href || href === "/products") continue;
    await page.goto(href);
    if (await page.getByRole("link", { name: /preview customizer/i }).isVisible().catch(() => false)) return href;
  }
  throw new Error("The isolated catalog has no customizable, purchasable product.");
}

async function awaitHydratedCustomizer(page: Page) {
  await expect(page.locator('.customizer-app[aria-busy="false"]')).toBeVisible();
}

async function uploadArtwork(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-e2e-artwork.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(page.getByText(/synthetic-e2e-artwork\.png added/i)).toBeVisible();
  await expect(page.locator(".customizer-artwork")).toHaveCount(1);
}

test.describe("customized purchase browser flow", () => {
  test.skip(!enabled, "Set RUN_CUSTOMIZED_PURCHASE_E2E=1 with E2E_DATABASE_URL to run this stateful suite.");
  test.beforeAll(requireConfiguredHarness);

  test("preserves draft isolation and reaches a Stripe sandbox Checkout Session", async ({ page, context, request }) => {
    const runtimeErrors: string[] = [];
    page.on("console", (message) => { if (message.type() === "error") runtimeErrors.push(message.text()); });
    page.on("pageerror", (error) => runtimeErrors.push(error.message));

    const productHref = await chooseCustomizableProduct(page);
    await page.goto(productHref);
    await page.getByRole("link", { name: /preview customizer/i }).click();
    await awaitHydratedCustomizer(page);
    await expect(page.locator(".customizer-artwork")).toHaveCount(0);
    const firstDraftUrl = page.url();
    expect(firstDraftUrl).toMatch(/draft=local_[0-9a-f-]{36}/i);

    await uploadArtwork(page);
    const frontMove = page.getByRole("button", { name: /move synthetic-e2e-artwork/i });
    await frontMove.press("ArrowRight");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByText(/No artwork layers on the back view/i)).toBeVisible();
    await uploadArtwork(page);
    await page.reload();
    await expect(page.getByRole("button", { name: "Back" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".customizer-artwork")).toHaveCount(1);
    await page.getByRole("button", { name: "Front" }).click();
    await expect(page.locator(".customizer-artwork")).toHaveCount(1);

    await page.goto(firstDraftUrl.replace(/([?&])draft=[^&]+/, ""));
    await awaitHydratedCustomizer(page);
    const secondDraftUrl = page.url();
    expect(secondDraftUrl).not.toBe(firstDraftUrl);
    await expect(page.locator(".customizer-artwork")).toHaveCount(0);

    await page.goto(firstDraftUrl);
    await awaitHydratedCustomizer(page);
    await expect(page.locator(".customizer-artwork")).toHaveCount(1);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.locator(".customizer-artwork")).toHaveCount(1);

    await page.getByRole("button", { name: /add customized shirt to cart/i }).click();
    await expect(page.getByText(/added to cart/i)).toBeVisible({ timeout: 30_000 });
    const storedCart = await page.evaluate(() => window.localStorage.getItem("thread-form-cart"));
    const parsedCart = JSON.parse(storedCart ?? "{}") as { items?: Array<{ variantId?: string; designId?: string }> };
    expect(parsedCart.items).toHaveLength(1);
    expect(parsedCart.items?.[0]?.variantId).toEqual(expect.any(String));
    expect(parsedCart.items?.[0]?.designId).toEqual(expect.any(String));
    expect(parsedCart.items?.[0]?.designId).not.toMatch(/^local_/);
    await page.goto("/cart");
    await expect(page.getByRole("link", { name: /continue to checkout/i })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: /continue to checkout/i }).click();
    await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();

    await page.getByLabel(/email/i).fill("customized-e2e@example.test");
    await page.getByLabel(/first name/i).fill("Custom");
    await page.getByLabel(/last name/i).fill("E2E");
    await page.getByLabel(/recipient/i).first().fill("Custom E2E");
    await page.getByLabel(/address line 1/i).first().fill("1 Test Street");
    await page.getByLabel(/city/i).first().fill("New York");
    await page.getByLabel(/state/i).first().fill("NY");
    await page.getByLabel(/postal code/i).first().fill("10001");
    await page.getByLabel(/country code/i).first().fill("US");
    await page.getByRole("button", { name: /prepare checkout preview/i }).click();
    await expect(page.getByText(/preview checkout/i)).toBeVisible({ timeout: 30_000 });

    let captureStripeSessionResponse: (value: Record<string, unknown>) => void;
    const stripeSessionResponse = new Promise<Record<string, unknown>>((resolve) => { captureStripeSessionResponse = resolve; });
    await page.route("**/api/payments/stripe/session", async (route) => {
      const response = await route.fetch();
      captureStripeSessionResponse(await response.json() as Record<string, unknown>);
      await route.fulfill({ response });
    });
    await page.getByRole("button", { name: /continue to stripe test checkout/i }).click();
    const stripeSessionBody = await stripeSessionResponse;
    expect(Object.keys(stripeSessionBody)).toEqual(["checkoutUrl"]);
    expect(stripeSessionBody.checkoutUrl).toEqual(expect.stringMatching(/^https:\/\/checkout\.stripe\.com\//));
    await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 30_000 });
    const renderedHtml = await page.content();
    expect(renderedHtml).not.toContain("storageKey");
    expect(renderedHtml).not.toContain("DESIGN_S3_SECRET_ACCESS_KEY");

    if (!hostedCheckout) {
      expect(runtimeErrors).toEqual([]);
      return;
    }

    await completeHostedCheckout(page);
    const sessionId = new URL(page.url()).searchParams.get("session_id");
    expect(sessionId).toMatch(/^cs_test_/);
    if (!sessionId) throw new Error("Stripe did not return a test Checkout Session ID.");
    process.env.DATABASE_URL = isolatedDatabase;
    const [{ PrismaPg }, { PrismaClient }, { stripeServerClient }, { createAdminSession, adminCookieName }] = await Promise.all([
      import("@prisma/adapter-pg"),
      import("../lib/generated/prisma/client.ts"),
      import("../lib/payments/stripe/client.server.ts"),
      import("../lib/admin/auth/session.ts").then(async (module) => ({ ...module, adminCookieName: (await import("../lib/admin/auth/config.ts")).adminCookieName })),
    ]);
    const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: isolatedDatabase! }) });
    try {
      const stripe = stripeServerClient(process.env.STRIPE_SECRET_KEY!);
      const event = JSON.stringify({ id: `evt_e2e_${Date.now()}`, object: "event", type: "checkout.session.completed", livemode: false, data: { object: { id: sessionId } } });
      const signature = stripe.webhooks.generateTestHeaderString({ payload: event, secret: process.env.STRIPE_WEBHOOK_SECRET! });
      const webhook = await request.post("/api/payments/stripe/webhook", { data: event, headers: { "stripe-signature": signature, "content-type": "application/json" } });
      expect(webhook.status()).toBe(200);
      await page.goto(`/checkout/success?session_id=${sessionId}`);
      await expect(page.getByRole("heading", { name: /verified test payment/i })).toBeVisible({ timeout: 30_000 });

      const intent = await database.checkoutIntent.findUniqueOrThrow({ where: { stripeCheckoutSessionId: sessionId } });
      const payment = await database.paymentRecord.findUniqueOrThrow({ where: { checkoutIntentId: intent.id } });
      expect(payment.status).toBe("ORDER_CREATED");
      const order = await database.order.findUniqueOrThrow({ where: { paymentRecordId: payment.id } });
      const orderItems = await database.orderItem.findMany({ where: { orderId: order.id } });
      expect(orderItems).toHaveLength(1);
      expect(orderItems[0].designId).toBeTruthy();
      const references = await database.orderItemAssetReference.findMany({ where: { orderItemId: orderItems[0].id } });
      expect(references).not.toHaveLength(0);
      const artifact = await database.productionArtifact.findFirst({ where: { orderItemId: orderItems[0].id, kind: "SOURCE_COPY", status: "READY" } });
      expect(artifact).toBeTruthy();

      const admin = await createAdminSession();
      await context.addCookies([{ name: adminCookieName(), value: admin.token, url: new URL("/", page.url()).origin, httpOnly: true, sameSite: "Lax" }]);
      await page.goto(`/admin/orders/${order.id}`);
      await expect(page.getByRole("heading", { name: order.orderNumber })).toBeVisible();
      const download = page.getByRole("link", { name: /download order-owned source artwork/i });
      await expect(download).toBeVisible();
      const href = await download.getAttribute("href");
      expect(href).toMatch(new RegExp(`/api/admin/orders/${order.id}/items/${orderItems[0].id}/artifacts/`));
      const artifactResponse = await request.get(href!);
      expect(artifactResponse.status()).toBe(200);
      expect(artifactResponse.headers()["content-type"]).toContain(artifact!.contentType);
      expect(createHash("sha256").update(await artifactResponse.body()).digest("hex")).toBe(artifact!.sha256);
      expect(page.url()).not.toContain("/api/admin/design-assets/");
    } finally {
      await database.$disconnect();
    }
    expect(runtimeErrors).toEqual([]);
  });
});
