import "server-only";
import { getCurrentCustomer } from "./session";

export async function requireCurrentCustomerApi() {
  const customer = await getCurrentCustomer();
  if (!customer) return null;
  return customer;
}
