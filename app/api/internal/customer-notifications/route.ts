import "server-only";
import { prisma } from "@/lib/prisma";
import { createCustomerEmailOutbox } from "@/lib/customer-email/outbox";

export async function POST(request: Request) {
  const secret = process.env.ORDER_EMAIL_CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const result = await createCustomerEmailOutbox(prisma).deliverBatch();
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
