"use client";
import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type CategoryOption = { id: string; name: string; slug: string; status: "ACTIVE" | "ARCHIVED" };
type Props = {
  csrfToken: string;
  categories: CategoryOption[];
  defaultHandle: string;
};

const families = ["APPAREL", "PRINTED_PACKAGING", "BANNER", "STICKER", "DTF_TRANSFER"] as const;
const shippingClasses = ["APPAREL", "UNSUPPORTED"] as const;
const taxClasses = ["APPAREL", "PRINTED_STICKER", "PRINTED_PACKAGING", "DTF_TRANSFER", "UNSUPPORTED"] as const;

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
}

export function AdminCatalogCreateForm({ csrfToken, categories, defaultHandle }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const handlePreview = useMemo(() => slugify(name) || defaultHandle, [defaultHandle, name]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setStatus(null);
    const form = new FormData(event.currentTarget);
    const payload = {
      csrfToken,
      name: String(form.get("name") ?? ""),
      handle: String(form.get("handle") ?? ""),
      categoryId: String(form.get("categoryId") ?? ""),
      productFamily: String(form.get("productFamily") ?? ""),
      description: String(form.get("description") ?? ""),
      customizationEligible: form.get("customizationEligible") === "on",
      shippingClass: String(form.get("shippingClass") ?? ""),
      taxClass: String(form.get("taxClass") ?? ""),
    };
    const response = await fetch("/api/admin/catalog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (response.ok) {
      setStatus("Draft product created.");
      router.push(`/admin/catalog/${body.product.id}`);
      router.refresh();
      return;
    }
    setError(body.error?.message ?? "The product could not be created.");
    setPending(false);
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>Create draft product</h2>
      <p>The product will always be created as DRAFT.</p>
      <label>
        Name
        <input name="name" required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Handle
        <input name="handle" required maxLength={80} defaultValue={defaultHandle} />
        <small>Suggested from name: {handlePreview}</small>
      </label>
      <label>
        Category
        <select name="categoryId" required defaultValue="">
          <option value="" disabled>Select a category</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name} ({category.slug}){category.status === "ARCHIVED" ? " [archived]" : ""}</option>)}
        </select>
      </label>
      <label>
        Product family
        <select name="productFamily" required defaultValue="APPAREL">
          {families.map((family) => <option key={family} value={family}>{family}</option>)}
        </select>
      </label>
      <label>
        Description
        <textarea name="description" maxLength={2000} rows={4} />
      </label>
      <label>
        <input name="customizationEligible" type="checkbox" />
        Customizable
      </label>
      <label>
        Shipping class
        <select name="shippingClass" defaultValue="UNSUPPORTED">
          {shippingClasses.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label>
        Tax class
        <select name="taxClass" defaultValue="UNSUPPORTED">
          {taxClasses.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Save Draft"}</button>
        <button className="button button-light" type="button" onClick={() => router.push("/admin/catalog")}>Cancel</button>
      </div>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
