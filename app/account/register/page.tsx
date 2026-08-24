import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/account/CustomerAuthForms";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a customer account.",
};

export default function AccountRegisterPage({ searchParams }: { searchParams?: { callbackUrl?: string } }) {
  return (
    <div className="shell page-wrap auth-page">
      <section className="auth-card">
        <p className="eyebrow">Customer account</p>
        <h1>Create account</h1>
        <RegisterForm callbackUrl={searchParams?.callbackUrl} />
        <p>
          Already have an account? <Link href={`/account/login${searchParams?.callbackUrl ? `?callbackUrl=${encodeURIComponent(searchParams.callbackUrl)}` : ""}`}>Sign in</Link>
        </p>
      </section>
    </div>
  );
}
