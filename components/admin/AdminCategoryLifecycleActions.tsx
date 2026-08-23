"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  csrfToken: string;
  categoryId: string;
  expectedVersion: number;
  action: "archive" | "restore";
};

export function AdminCategoryLifecycleActions({ csrfToken, categoryId, expectedVersion, action }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    const response = await fetch(`/api/admin/catalog/categories/${categoryId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csrfToken, expectedVersion, action }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) {
      router.refresh();
      return;
    }
    setError(body.error?.message ?? "The category could not be updated.");
    setPending(false);
  }

  return (
    <button className="button button-light" type="button" disabled={pending} onClick={submit}>
      {pending ? "Saving…" : action === "archive" ? "Archive" : "Restore"}
      {error ? <span className="sr-only">{error}</span> : null}
    </button>
  );
}
