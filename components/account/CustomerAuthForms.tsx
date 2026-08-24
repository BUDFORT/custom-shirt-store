"use client";

import { useState } from "react";
import { signIn, signOut } from "next-auth/react";

function safeRedirect(callbackUrl?: string) {
  return callbackUrl && callbackUrl.startsWith("/") ? callbackUrl : "/account";
}

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const redirectTo = safeRedirect(callbackUrl);
  return (
    <form
      className="auth-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setBusy(true);
        setMessage("");
        const result = await signIn("credentials", {
          email: String(data.get("email") ?? ""),
          password: String(data.get("password") ?? ""),
          redirect: false,
          redirectTo,
        });
        if (result?.error) setMessage("Email or password was not recognized.");
        else window.location.assign(redirectTo);
        setBusy(false);
      }}
    >
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button type="submit" className="button button-dark" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" className="button" onClick={() => void signIn("google", { redirectTo })}>
        Continue with Google
      </button>
      <button type="button" className="button" onClick={() => void signIn("apple", { redirectTo })}>
        Continue with Apple
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}

export function RegisterForm({ callbackUrl }: { callbackUrl?: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const redirectTo = safeRedirect(callbackUrl);
  return (
    <form
      className="auth-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setBusy(true);
        setMessage("");
        const response = await fetch("/api/account/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: String(data.get("email") ?? ""),
            password: String(data.get("password") ?? ""),
            name: String(data.get("name") ?? ""),
          }),
        });
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
          setMessage(payload?.error?.message ?? "We couldn’t create that account.");
          setBusy(false);
          return;
        }
        const result = await signIn("credentials", {
          email: String(data.get("email") ?? ""),
          password: String(data.get("password") ?? ""),
          redirect: false,
          redirectTo,
        });
        if (result?.error) setMessage("Account created, but sign in needs another try.");
        else window.location.assign(redirectTo);
        setBusy(false);
      }}
    >
      <label>
        Name
        <input name="name" type="text" autoComplete="name" />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      <button type="submit" className="button button-dark" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </button>
      <button type="button" className="button" onClick={() => void signIn("google", { redirectTo })}>
        Continue with Google
      </button>
      <button type="button" className="button" onClick={() => void signIn("apple", { redirectTo })}>
        Continue with Apple
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}

export function SignOutButton({ redirectTo = "/" }: { redirectTo?: string }) {
  return (
    <button type="button" className="button" onClick={() => void signOut({ redirectTo })}>
      Sign out
    </button>
  );
}
