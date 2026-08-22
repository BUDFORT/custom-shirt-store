"use client";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  csrfToken: string;
  method?: { id: string; code: string; name: string; description: string | null; version: number; codeLocked: boolean };
  mode: "create" | "edit";
};

export function AdminProductionMethodForm({ csrfToken, method, mode }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(method?.name ?? "");
  const [code, setCode] = useState(method?.code ?? "");
  const [description, setDescription] = useState(method?.description ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const body = {
      csrfToken,
      expectedVersion: method?.version,
      name,
      code,
      description,
    };
    const response = await fetch(mode === "create" ? "/api/admin/production-methods" : `/api/admin/production-methods/${method?.id}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (response.ok) {
      router.push(`/admin/production-methods/${payload.method.id}`);
      router.refresh();
      return;
    }
    setError(payload.error?.message ?? "The production method could not be saved.");
    setPending(false);
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>{mode === "create" ? "Create production method" : "Edit production method"}</h2>
      {mode === "edit" && <input type="hidden" name="expectedVersion" value={method?.version ?? 1} />}
      <label>
        Code
        <input name="code" required maxLength={80} value={code} onChange={(event) => setCode(event.target.value)} readOnly={method?.codeLocked ?? false} />
      </label>
      <label>
        Name
        <input name="name" required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Description
        <textarea name="description" maxLength={2000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <button className="button button-light" type="button" onClick={() => router.back()}>Cancel</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
