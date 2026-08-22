import "server-only";
import { Prisma } from "../../generated/prisma/client.ts";
import type { PrismaClient, ProductFamily, ProductShippingClass, ProductTaxClass } from "../../generated/prisma/client.ts";
import type { AdminPrincipal } from "../auth/types.ts";
import { AdminAuthError } from "../auth/errors.ts";
import { recordAuditEvent } from "../audit.ts";

type CatalogDatabase = PrismaClient;

type CatalogCreateInput = Readonly<{
  name: string;
  handle: string;
  categoryId: string;
  productFamily: ProductFamily;
  description?: string;
  customizationEligible?: boolean;
  shippingClass?: ProductShippingClass;
  taxClass?: ProductTaxClass;
}>;

type CatalogUpdateInput = Readonly<{
  productId: string;
  expectedVersion: number;
  name: string;
  handle: string;
  categoryId: string;
  productFamily: ProductFamily;
  description?: string;
  customizationEligible?: boolean;
  shippingClass?: ProductShippingClass;
  taxClass?: ProductTaxClass;
}>;

const handlePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const families = new Set<ProductFamily>(["APPAREL", "PRINTED_PACKAGING", "BANNER", "STICKER", "DTF_TRANSFER"]);
const shippingClasses = new Set<ProductShippingClass>(["APPAREL", "UNSUPPORTED"]);
const taxClasses = new Set<ProductTaxClass>(["APPAREL", "PRINTED_STICKER", "PRINTED_PACKAGING", "DTF_TRANSFER", "UNSUPPORTED"]);

function normalizeHandle(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
}

function validateHandle(value: string) {
  const normalized = normalizeHandle(value);
  if (!normalized || normalized.length > 80 || !handlePattern.test(normalized)) {
    throw new AdminAuthError("INVALID_REQUEST", "Product handle is invalid.", 400);
  }
  return normalized;
}

function validateName(value: string) {
  const name = value.trim();
  if (!name || name.length > 160) throw new AdminAuthError("INVALID_REQUEST", "Product name is invalid.", 400);
  return name;
}

function validateFamily(value: ProductFamily) {
  if (!families.has(value)) throw new AdminAuthError("INVALID_REQUEST", "Product family is invalid.", 400);
  return value;
}

function validateShippingClass(value: ProductShippingClass | undefined) {
  if (value === undefined) return "UNSUPPORTED";
  if (!shippingClasses.has(value)) throw new AdminAuthError("INVALID_REQUEST", "Shipping class is invalid.", 400);
  return value;
}

function validateTaxClass(value: ProductTaxClass | undefined) {
  if (value === undefined) return "UNSUPPORTED";
  if (!taxClasses.has(value)) throw new AdminAuthError("INVALID_REQUEST", "Tax class is invalid.", 400);
  return value;
}

function safeText(value: string | undefined, max: number) {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed.length > max) throw new AdminAuthError("INVALID_REQUEST", "Product description is invalid.", 400);
  return trimmed;
}

export async function createDraftProduct(database: CatalogDatabase, principal: AdminPrincipal, input: CatalogCreateInput) {
  try {
    const name = validateName(input.name);
    const slug = validateHandle(input.handle);
    const description = safeText(input.description, 2000) ?? "";
    const category = await database.category.findUnique({ where: { id: input.categoryId }, select: { id: true } });
    if (!category) throw new AdminAuthError("INVALID_REQUEST", "Selected category was not found.", 400);
    const productFamily = validateFamily(input.productFamily);
    const shippingClass = validateShippingClass(input.shippingClass);
    const taxClass = validateTaxClass(input.taxClass);

    const product = await database.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          categoryId: category.id,
          slug,
          version: 1,
          name,
          description,
          fit: "",
          details: [],
          art: "",
          accent: "",
          status: "DRAFT",
          customizationEligible: Boolean(input.customizationEligible),
          shippingClass,
          taxClass,
          productFamily,
        },
        select: {
          id: true,
          slug: true,
          name: true,
          version: true,
          status: true,
          categoryId: true,
          productFamily: true,
        },
      });

      await recordAuditEvent(tx as never, principal, {
        action: "catalog.product_created",
        resourceType: "Product",
        resourceId: created.id,
        metadata: {
          productId: created.id,
          name: created.name,
          handle: created.slug,
          status: created.status,
          categoryId: created.categoryId,
          productFamily: created.productFamily,
        },
      });

      return created;
    });

    return Object.freeze(product);
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AdminAuthError("DUPLICATE_HANDLE", "A product with this handle already exists.", 409);
    }
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The product could not be created.", 503);
  }
}

export async function updateProductBasics(database: CatalogDatabase, principal: AdminPrincipal, input: CatalogUpdateInput) {
  try {
    const productId = input.productId.trim();
    if (!productId) throw new AdminAuthError("INVALID_REQUEST", "Product ID is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Product version is invalid.", 400);
    const name = validateName(input.name);
    const description = safeText(input.description, 2000) ?? "";
    const productFamily = validateFamily(input.productFamily);
    const shippingClass = validateShippingClass(input.shippingClass);
    const taxClass = validateTaxClass(input.taxClass);

    const result = await database.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, slug: true, version: true, status: true, categoryId: true, name: true, description: true, customizationEligible: true, shippingClass: true, taxClass: true, productFamily: true },
      });
      if (!current) throw new AdminAuthError("NOT_FOUND", "The product could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);

      const nextSlug = validateHandle(input.handle);
      if (current.status !== "DRAFT" && nextSlug !== current.slug) {
        throw new AdminAuthError("INVALID_REQUEST", "Handle changes are only allowed while the product is a draft.", 400);
      }
      const category = await tx.category.findUnique({ where: { id: input.categoryId }, select: { id: true } });
      if (!category) throw new AdminAuthError("INVALID_REQUEST", "Selected category was not found.", 400);

      const updateData = {
        name,
        description,
        categoryId: category.id,
        productFamily,
        customizationEligible: Boolean(input.customizationEligible),
        shippingClass,
        taxClass,
        slug: current.status === "DRAFT" ? nextSlug : current.slug,
        version: { increment: 1 },
      };

      const updated = await tx.product.updateMany({
        where: { id: productId, version: expectedVersion, ...(current.status !== "DRAFT" ? { slug: current.slug } : {}) },
        data: updateData,
      });
      if (updated.count !== 1) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);

      const next = {
        id: current.id,
        slug: current.status === "DRAFT" ? nextSlug : current.slug,
        name,
        version: expectedVersion + 1,
        status: current.status,
        categoryId: category.id,
        productFamily,
        description,
        customizationEligible: Boolean(input.customizationEligible),
        shippingClass,
        taxClass,
      } as const;

      await recordAuditEvent(tx as never, principal, {
        action: "catalog.product_updated",
        resourceType: "Product",
        resourceId: next.id,
        metadata: {
          productId: next.id,
          previousVersion: current.version,
          newVersion: next.version,
          changedFields: [
            current.name !== next.name ? "name" : null,
            current.slug !== next.slug ? "handle" : null,
            current.description !== next.description ? "description" : null,
            current.categoryId !== next.categoryId ? "categoryId" : null,
            current.productFamily !== next.productFamily ? "productFamily" : null,
            current.customizationEligible !== next.customizationEligible ? "customizationEligible" : null,
            current.shippingClass !== next.shippingClass ? "shippingClass" : null,
            current.taxClass !== next.taxClass ? "taxClass" : null,
          ].filter((value): value is string => value !== null).join(","),
        },
      });

      return Object.freeze(next);
    });

    return result;
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AdminAuthError("DUPLICATE_HANDLE", "A product with this handle already exists.", 409);
    }
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The product could not be updated.", 503);
  }
}
