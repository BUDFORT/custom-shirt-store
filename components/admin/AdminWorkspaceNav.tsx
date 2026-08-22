"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = Readonly<{ href: string; label: string }>;

const items: readonly Item[] = [
  { href: "overview", label: "Overview" },
  { href: "images", label: "Images" },
  { href: "production-methods", label: "Production Methods" },
  { href: "customization", label: "Customization" },
];

export function AdminWorkspaceNav({ productId }: { productId: string }) {
  const pathname = usePathname();
  const current = pathname.startsWith(`/admin/catalog/${productId}/images`)
    ? "images"
    : pathname.startsWith(`/admin/catalog/${productId}/production-methods`)
      ? "production-methods"
      : pathname.startsWith(`/admin/customization/assignments`)
        ? "customization"
        : "overview";
  return <nav aria-label="Product workspace" className="admin-workspace-nav"><ul>{items.map((item) => item.href === "overview" ? <li key={item.href}>{current === "overview" ? <span aria-current="page" className="admin-workspace-current">{item.label}</span> : <Link href={`/admin/catalog/${productId}`}>{item.label}</Link>}</li> : item.href === "customization" ? <li key={item.href}>{current === "customization" ? <span aria-current="page" className="admin-workspace-current">{item.label}</span> : <Link href={`/admin/customization/assignments?productId=${productId}`}>{item.label}</Link>}</li> : <li key={item.href}>{current === item.href ? <span aria-current="page" className="admin-workspace-current">{item.label}</span> : <Link href={`/admin/catalog/${productId}/${item.href}`}>{item.label}</Link>}</li>)}</ul></nav>;
}
