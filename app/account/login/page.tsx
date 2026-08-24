import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/account/CustomerAuthForms";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your customer account.",
};

export default function AccountLoginPage({ searchParams }: { searchParams?: { callbackUrl?: string } }) {
  return (
    <div className="shell page-wrap auth-page">
      <section className="auth-card">
        <p className="eyebrow">Customer account</p>
        <h1>Sign in</h1>
        <LoginForm callbackUrl={searchParams?.callbackUrl} />
        <p>
          Need an account? <Link href={`/account/register${searchParams?.callbackUrl ? `?callbackUrl=${encodeURIComponent(searchParams.callbackUrl)}` : ""}`}>Create one</Link>
        </p>
      </section>
    </div>
  );
}
