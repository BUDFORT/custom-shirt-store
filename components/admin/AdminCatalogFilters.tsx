"use client";
import { useRouter } from "next/navigation";
export function AdminCatalogFilters({ values }: { values: Record<string, string> }) {
  const router = useRouter();
  return <form className="admin-filters" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const params = new URLSearchParams(); for (const key of ["q", "status", "category", "family", "customizable"]) { const value = String(form.get(key) || ""); if (value) params.set(key, value); } router.push(`/admin/catalog?${params}`); }}>
    <label>Search<input name="q" defaultValue={values.q} placeholder="Name or handle" /></label>
    <label>Category<input name="category" defaultValue={values.category} placeholder="Category slug" /></label>
    <label>Status<select name="status" defaultValue={values.status || ""}><option value="">All</option><option>DRAFT</option><option>ACTIVE</option><option>ARCHIVED</option></select></label>
    <label>Family<select name="family" defaultValue={values.family || ""}><option value="">All</option><option>APPAREL</option><option>PRINTED_PACKAGING</option><option>BANNER</option><option>STICKER</option><option>DTF_TRANSFER</option></select></label>
    <label>Customizable<select name="customizable" defaultValue={values.customizable || ""}><option value="">All</option><option value="true">Yes</option><option value="false">No</option></select></label>
    <button className="button" type="submit">Apply filters</button>
  </form>;
}
