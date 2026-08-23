"use client";
import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type CategoryOption = { id: string; name: string; slug: string; status: "ACTIVE" | "ARCHIVED" };
type Product = {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  productFamily: string;
  customizable: boolean;
  shippingClass: string;
  taxClass: string;
  version: number;
  categoryId: string;
};
type Props = { csrfToken: string; product: Product; categories: CategoryOption[]; canEditHandle: boolean };
const families = ["APPAREL", "PRINTED_PACKAGING", "BANNER", "STICKER", "DTF_TRANSFER"] as const;
const shippingClasses = ["APPAREL", "UNSUPPORTED"] as const;
const taxClasses = ["APPAREL", "PRINTED_STICKER", "PRINTED_PACKAGING", "DTF_TRANSFER", "UNSUPPORTED"] as const;
export function AdminCatalogEditForm({ csrfToken, product, categories, canEditHandle }: Props) {
  const router = useRouter();
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description);
  const [handle, setHandle] = useState(product.slug);
  const [categoryId, setCategoryId] = useState(product.categoryId || (categories[0]?.id ?? ""));
  const [productFamily, setProductFamily] = useState(product.productFamily);
  const [customizable, setCustomizable] = useState(product.customizable);
  const [shippingClass, setShippingClass] = useState(product.shippingClass);
  const [taxClass, setTaxClass] = useState(product.taxClass);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const handlePreview = useMemo(() => handle.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-"), [handle]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setFieldErrors({});
    const form = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/catalog/${product.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csrfToken, expectedVersion: Number(form.get("expectedVersion")), name, handle, categoryId, productFamily, description, customizationEligible: customizable, shippingClass, taxClass }),
    });
    const body = await response.json();
    if (response.ok) { router.push(`/admin/catalog/${body.product.id}`); router.refresh(); return; }
    if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
    setError(body.error?.message ?? "The product could not be updated.");
    setPending(false);
  }
  return <form className="admin-detail-section" onSubmit={submit}><h2>Edit basics</h2><input type="hidden" name="expectedVersion" value={product.version} /><label>Name<input name="name" required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label><label>Handle{canEditHandle ? <input name="handle" required maxLength={80} value={handle} onChange={(event) => setHandle(event.target.value)} /> : <span>{handle}</span>}<small>{canEditHandle ? `Current preview: ${handlePreview}` : "Handle changes are locked for non-draft products."}</small></label><label>Category<select name="categoryId" required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name} ({category.slug}){category.status === "ARCHIVED" ? " [archived]" : ""}</option>)}</select></label><label>Product family<select name="productFamily" required value={productFamily} onChange={(event) => setProductFamily(event.target.value as typeof productFamily)}>{families.map((family) => <option key={family} value={family}>{family}</option>)}</select></label><label>Description<textarea name="description" maxLength={2000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></label><label><input name="customizationEligible" type="checkbox" checked={customizable} onChange={(event) => setCustomizable(event.target.checked)} /> Customization eligible</label><small>Catalog-level eligibility only. This does not create templates or activate the product.</small><label>Shipping class<select name="shippingClass" value={shippingClass} onChange={(event) => setShippingClass(event.target.value as typeof shippingClass)}>{shippingClasses.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>Tax class<select name="taxClass" value={taxClass} onChange={(event) => setTaxClass(event.target.value as typeof taxClass)}>{taxClasses.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><div className="admin-actions"><button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Save Changes"}</button><button className="button button-light" type="button" onClick={() => router.push(`/admin/catalog/${product.id}`)}>Cancel</button></div>{fieldErrors.handle && <p role="alert">{fieldErrors.handle}</p>}{error && !fieldErrors.handle && <p role="alert">{error}</p>}</form>;
}
