import { NextResponse } from "next/server";
import { requireDesignOwner } from "@/lib/designs/session";
import { parseSaveDesign, readDesignJson } from "@/lib/designs/request";
import { saveCustomerDesignTransaction } from "@/lib/designs/customer-save";
import { prisma } from "@/lib/prisma";
import { requireCurrentCustomerApi } from "@/lib/customer-auth/require-current-customer-api";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const customer = await requireCurrentCustomerApi();
    if (!customer) return NextResponse.json({ error: { message: "Sign in required." } }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const owner = await requireDesignOwner(false);
    const input = parseSaveDesign(await readDesignJson(request));
    const result = await saveCustomerDesignTransaction(prisma, input, owner.ownerKeyHash, customer.id);
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The design could not be saved.";
    const status = /sign in required/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
