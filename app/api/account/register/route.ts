import { NextResponse } from "next/server";
import { registerCustomer } from "@/lib/customer-auth/register";
import { sanitizedCustomerAuthError } from "@/lib/customer-auth/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string; name?: string };
    if (!body.email || !body.password) {
      return NextResponse.json({ error: { code: "INVALID_REQUEST", message: "Email and password are required." } }, { status: 400 });
    }
    const result = await registerCustomer({ email: body.email, password: body.password, name: body.name }, request);
    return NextResponse.json({ customerId: result.customerId, email: result.email, name: result.name }, { status: 201 });
  } catch (error) {
    const safe = sanitizedCustomerAuthError(error);
    return NextResponse.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status });
  }
}
