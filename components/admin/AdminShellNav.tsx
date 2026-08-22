"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; permission?: boolean };
type Group = { label: string; items: Item[] };

export function AdminShellNav({ groups }: { groups: Group[] }) {
  const pathname = usePathname();
  return <nav aria-label="Admin navigation" className="admin-shell-nav"><ul className="admin-shell-nav-groups">{groups.map((group) => <li key={group.label}><section><p className="eyebrow">{group.label}</p><ul className="admin-shell-nav-list">{group.items.filter((item) => item.permission !== false).map((item) => <li key={item.href}>{pathname === item.href ? <span aria-current="page" className="admin-shell-nav-current">{item.label}</span> : <Link href={item.href}>{item.label}</Link>}</li>)}</ul></section></li>)}</ul></nav>;
}
