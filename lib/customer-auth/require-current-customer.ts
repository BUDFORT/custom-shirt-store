import "server-only";
import { redirect } from "next/navigation";
import { getCurrentCustomer } from "./session";

export async function requireCurrentCustomer(redirectTo = "/account/login?callbackUrl=%2Faccount%2Fdesigns") {
  const customer = await getCurrentCustomer();
  if (!customer) redirect(redirectTo);
  return customer;
}
