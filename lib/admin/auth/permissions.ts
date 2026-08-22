import "server-only";
import { AdminAuthError } from "./errors.ts";
import type { AdminPrincipal } from "./types.ts";

export const ADMIN_PERMISSIONS = {
  ORDERS_READ: "orders:read",
  ORDERS_FULFILL: "orders:fulfill",
  CATALOG_READ: "catalog:read",
  CATALOG_WRITE: "catalog:write",
  CUSTOMIZATION_ADMIN: "customization:admin",
  ARTWORK_READ: "artwork:read",
  PRODUCTION_ADMIN: "production:admin",
  INVENTORY_ADMIN: "inventory:admin",
  INVENTORY_READ: "inventory:read",
  INVENTORY_RECEIVE: "inventory:receive",
  INVENTORY_ADJUST: "inventory:adjust",
  INVENTORY_RETURNS: "inventory:returns",
  INVENTORY_DAMAGE: "inventory:damage",
  INVENTORY_RECONCILE: "inventory:reconcile",
  SETTINGS_ADMIN: "settings:admin",
} as const;
export type AdminPermission = typeof ADMIN_PERMISSIONS[keyof typeof ADMIN_PERMISSIONS];

/** Existing ADMIN sessions retain full access while configurable role bundles are introduced. */
export function hasAdminPermission(principal: AdminPrincipal, permission: AdminPermission): boolean {
  void permission;
  return principal.role === "ADMIN";
}

export function requireAdminPermission(principal: AdminPrincipal, permission: AdminPermission): void {
  if (!hasAdminPermission(principal, permission)) throw new AdminAuthError("FORBIDDEN", "Admin authorization is required.", 403);
}
