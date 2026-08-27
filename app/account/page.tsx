import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getCurrentCustomer } from "@/lib/customer-auth/session";
import { SignOutButton } from "@/components/account/CustomerAuthForms";

export const metadata: Metadata = {
  title: "My account",
  description: "View your customer account.",
};

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/account/login?callbackUrl=%2Faccount");
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/account/login?callbackUrl=%2Faccount");
  return (
    <div className="shell page-wrap auth-page">
      <section className="auth-card">
        <p className="eyebrow">Customer account</p>
        <h1>My Account</h1>
        <dl className="account-summary">
          <div>
            <dt>Name</dt>
            <dd>{customer.name ?? "Not set"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{customer.email}</dd>
          </div>
        </dl>
        <div className="auth-actions">
          <Link className="button button-dark" href="/account/orders">Orders</Link>
          <Link className="button button-dark" href="/account/designs">My Designs</Link>
          <SignOutButton redirectTo="/" />
          <Link className="button" href="/products">Continue shopping</Link>
        </div>
      </section>
    </div>
  );
}
