"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type MenuItem = Readonly<{ href: string; label: string; permission: boolean }>;
type MenuGroup = Readonly<{ label: string; items: readonly MenuItem[] }>;

type Props = {
  children: React.ReactNode;
  groups: readonly MenuGroup[];
};

const moduleLabelForPath = (pathname: string) => {
  if (pathname.startsWith("/admin/catalog")) return "Catalog";
  if (pathname.startsWith("/admin/orders")) return "Orders";
  if (pathname.startsWith("/admin/inventory")) return "Inventory";
  if (pathname.startsWith("/admin/purchasing")) return "Purchasing";
  if (pathname.startsWith("/admin/production-methods")) return "Production Methods";
  if (pathname.startsWith("/admin/customization")) return "Customization";
  return "Dashboard";
};

export function AdminShellChrome({ children, groups }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const currentSection = useMemo(() => moduleLabelForPath(pathname), [pathname]);
  const visibleGroups = useMemo(() => groups.map((group) => ({ ...group, items: group.items.filter((item) => item.permission) })).filter((group) => group.items.length), [groups]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!open) return;
      const target = event.target as Node | null;
      if (menuRef.current && target && !menuRef.current.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("keydown", onKeyDown);
  };
  }, [open]);
  const shouldRenderShell = pathname !== "/admin/login" && visibleGroups.length > 0;
  if (!shouldRenderShell) return <>{children}</>;
  return <div className="admin-shell-frame"><header className="admin-shell-bar"><div className="admin-shell-brand"><span className="admin-shell-kicker">Admin</span><strong>{currentSection}</strong></div><div className="admin-shell-menu" ref={menuRef}><button ref={triggerRef} type="button" className="button button-light admin-shell-menu-trigger" aria-expanded={open} aria-haspopup="menu" aria-controls="admin-shell-menu-panel" onClick={() => setOpen((value) => !value)}>Menu <span aria-hidden="true">▾</span></button>{open ? <div id="admin-shell-menu-panel" className="admin-shell-menu-panel" role="menu" aria-label="Admin menu"><nav aria-label="Admin modules"><ul className="admin-shell-menu-groups">{visibleGroups.map((group) => <li key={group.label}><section><p className="eyebrow">{group.label}</p><ul>{group.items.map((item) => <li key={item.href}>{pathname === item.href ? <span aria-current="page" className="admin-shell-menu-current">{item.label}</span> : <Link role="menuitem" href={item.href} onClick={() => setOpen(false)}>{item.label}</Link>}</li>)}</ul></section></li>)}</ul></nav></div> : null}</div></header><main className="admin-shell-main">{children}</main></div>;
}
