import "server-only";
import { AdminAuthError } from "./errors.ts";
import type { AdminPrincipal } from "./types.ts";

export const ADMIN_PERMISSIONS = {
  DASHBOARD_READ: "dashboard:read",
  CATALOG_READ: "catalog:read",
  CATALOG_CATEGORIES_READ: "catalog:categories:read",
  CATALOG_CATEGORIES_CREATE: "catalog:categories:create",
  CATALOG_CATEGORIES_UPDATE: "catalog:categories:update",
  CATALOG_CATEGORIES_ARCHIVE: "catalog:categories:archive",
  CATALOG_CATEGORIES_RESTORE: "catalog:categories:restore",
  CATALOG_CREATE: "catalog:create",
  CATALOG_UPDATE: "catalog:update",
  CATALOG_ACTIVATE: "catalog:activate",
  CATALOG_ARCHIVE: "catalog:archive",
  CATALOG_RESTORE: "catalog:restore",
  CATALOG_VARIANTS_ACTIVATE: "catalog:variants:activate",
  CATALOG_VARIANTS_DEACTIVATE: "catalog:variants:deactivate",
  CATALOG_IMAGES_UPDATE: "catalog:images:update",
  CATALOG_VARIANTS_CREATE: "catalog:variants:create",
  CATALOG_VARIANTS_UPDATE: "catalog:variants:update",
  PRODUCTION_METHODS_READ: "production-methods:read",
  PRODUCTION_METHODS_CREATE: "production-methods:create",
  PRODUCTION_METHODS_UPDATE: "production-methods:update",
  PRODUCTION_METHODS_ARCHIVE: "production-methods:archive",
  PRODUCTION_METHODS_ASSIGN: "production-methods:assign",
  CUSTOMIZATION_READ: "customization:read",
  CUSTOMIZATION_CREATE: "customization:create",
  CUSTOMIZATION_UPDATE: "customization:update",
  CUSTOMIZATION_VERSION: "customization:version",
  CUSTOMIZATION_ASSIGN: "customization:assign",
  ARTWORK_READ: "artwork:read",
  ORDERS_READ: "orders:read",
  ORDERS_FULFILL: "orders:fulfill",
  ORDERS_ARTIFACTS_READ: "orders:artifacts:read",
  PRODUCTION_ADMIN: "production:admin",
  INVENTORY_ADMIN: "inventory:admin",
  INVENTORY_READ: "inventory:read",
  INVENTORY_INITIALIZE: "inventory:initialize",
  INVENTORY_RECEIVE: "inventory:receive",
  INVENTORY_ADJUST: "inventory:adjust",
  INVENTORY_RETURNS: "inventory:returns",
  INVENTORY_DAMAGE: "inventory:damage",
  INVENTORY_RECONCILE: "inventory:reconcile",
  PURCHASING_READ: "purchasing:read",
  PURCHASING_RECEIVE: "purchasing:receive",
  CUSTOMIZATION_ADMIN: "customization:admin",
  SETTINGS_ADMIN: "settings:admin",
} as const;
export type AdminPermission = typeof ADMIN_PERMISSIONS[keyof typeof ADMIN_PERMISSIONS];

const ROLE_PERMISSION_MAP: Record<AdminPrincipal["role"], ReadonlySet<AdminPermission>> = {
  ADMIN: new Set(Object.values(ADMIN_PERMISSIONS)),
};

export function resolveAdminPermissions(principal: AdminPrincipal): ReadonlySet<AdminPermission> {
  return ROLE_PERMISSION_MAP[principal.role] ?? new Set();
}

/** Existing ADMIN sessions retain full access while configurable role bundles are introduced. */
export function hasAdminPermission(principal: AdminPrincipal, permission: AdminPermission): boolean {
  return resolveAdminPermissions(principal).has(permission);
}

export function requireAdminPermission(principal: AdminPrincipal, permission: AdminPermission): void {
  if (!hasAdminPermission(principal, permission)) throw new AdminAuthError("FORBIDDEN", "Admin authorization is required.", 403);
}
