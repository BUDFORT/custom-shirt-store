"use client";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  csrfToken: string;
  mode: "create" | "edit";
  categoryId?: string;
  initialName?: string;
  initialSlug?: string;
  expectedVersion?: number;
};

export function AdminCategoryForm({ csrfToken, mode, categoryId, initialName = "", initialSlug = "", expectedVersion }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initialName);
  const [slug, setSlug] = useState(initialSlug);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = event.currentTarget;
    const response = await fetch(mode === "create" ? "/api/admin/catalog/categories" : `/api/admin/catalog/categories/${categoryId}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        csrfToken,
        ...(mode === "edit" ? { expectedVersion } : {}),
        name,
        slug,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) {
      router.push(mode === "create" ? `/admin/catalog/categories/${body.category.id}` : `/admin/catalog/categories/${categoryId}`);
      router.refresh();
      form.reset();
      return;
    }
    setError(body.error?.message ?? "The category could not be saved.");
    setPending(false);
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>{mode === "create" ? "Create Category" : "Edit Category"}</h2>
      <label>
        Name
        <input name="name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Slug
        <input name="slug" required maxLength={80} value={slug} onChange={(event) => setSlug(event.target.value)} />
      </label>
      {mode === "edit" ? <input type="hidden" name="expectedVersion" value={expectedVersion ?? 1} /> : null}
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : mode === "create" ? "Create Category" : "Save Category"}</button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}
