import "server-only";
import { Prisma } from "../../generated/prisma/client.ts";
import type { PrismaClient, ProductFamily, ProductShippingClass, ProductStatus, ProductTaxClass } from "../../generated/prisma/client.ts";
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

type ProductActivationReadiness = Readonly<{
  ready: boolean;
  blockers: readonly string[];
  variantCount: number;
  activeVariantCount: number;
  activeVariantUsableCount: number;
  imageCount: number;
  productionMethodCount: number;
  customizationEligible: boolean;
  defaultTemplateAssigned: boolean;
}>;

type ProductLifecycleResult = Readonly<{ id: string; status: ProductStatus; version: number }>;
type VariantLifecycleResult = Readonly<{ id: string; productId: string; status: "ACTIVE" | "DRAFT" | "DISCONTINUED"; version: number }>;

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

function toActivationReadiness(input: {
  status: ProductStatus;
  variantCount: number;
  activeVariantCount: number;
  activeVariantUsableCount: number;
  imageCount: number;
  productionMethodCount: number;
  customizationEligible: boolean;
  defaultTemplateAssigned: boolean;
}): ProductActivationReadiness {
  const blockers = [
    input.activeVariantCount > 0 ? null : "Activate at least one variant.",
    input.imageCount > 0 ? null : "Add at least one product image.",
    input.productionMethodCount > 0 ? null : "Assign at least one production method.",
    input.customizationEligible && input.activeVariantCount > input.activeVariantUsableCount ? "Assign a customization template to each active variant or set a default customization template." : null,
  ].filter((item): item is string => item !== null);
  return Object.freeze({
    ready: input.status === "DRAFT" && blockers.length === 0,
    blockers,
    variantCount: input.variantCount,
    activeVariantCount: input.activeVariantCount,
    activeVariantUsableCount: input.activeVariantUsableCount,
    imageCount: input.imageCount,
    productionMethodCount: input.productionMethodCount,
    customizationEligible: input.customizationEligible,
    defaultTemplateAssigned: input.defaultTemplateAssigned,
  });
}

export async function getProductActivationReadiness(database: CatalogDatabase, productId: string): Promise<ProductActivationReadiness | null> {
  const product = await database.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      status: true,
      customizationEligible: true,
      defaultCustomizationTemplateId: true,
      _count: { select: { variants: true, images: true, productionMethods: true } },
      variants: { select: { status: true, customizationTemplateId: true }, take: 500 },
    },
  });
  if (!product) return null;
  return toActivationReadiness({
    status: product.status,
    variantCount: product._count.variants,
    activeVariantCount: product.variants.filter((variant) => variant.status === "ACTIVE").length,
    activeVariantUsableCount: product.customizationEligible ? product.variants.filter((variant) => variant.status === "ACTIVE" && (Boolean(product.defaultCustomizationTemplateId) || Boolean(variant.customizationTemplateId))).length : product.variants.filter((variant) => variant.status === "ACTIVE").length,
    imageCount: product._count.images,
    productionMethodCount: product._count.productionMethods,
    customizationEligible: product.customizationEligible,
    defaultTemplateAssigned: Boolean(product.defaultCustomizationTemplateId),
  });
}

export async function createDraftProduct(database: CatalogDatabase, principal: AdminPrincipal, input: CatalogCreateInput) {
  try {
    const name = validateName(input.name);
    const slug = validateHandle(input.handle);
    const description = safeText(input.description, 2000) ?? "";
    const category = await database.category.findUnique({ where: { id: input.categoryId }, select: { id: true, status: true } });
    if (!category) throw new AdminAuthError("INVALID_REQUEST", "Selected category was not found.", 400);
    if (category.status !== "ACTIVE") throw new AdminAuthError("INVALID_REQUEST", "Selected category is archived.", 400);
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
      const category = await tx.category.findUnique({ where: { id: input.categoryId }, select: { id: true, status: true } });
      if (!category) throw new AdminAuthError("INVALID_REQUEST", "Selected category was not found.", 400);
      if (category.status !== "ACTIVE" && current.categoryId !== category.id) {
        throw new AdminAuthError("INVALID_REQUEST", "Selected category is archived.", 400);
      }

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

export async function activateProduct(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; expectedVersion: number }) {
  try {
    const productId = input.productId.trim();
    if (!productId) throw new AdminAuthError("INVALID_REQUEST", "Product ID is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Product version is invalid.", 400);

    return await database.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id: productId },
        select: {
          id: true,
          status: true,
          version: true,
          customizationEligible: true,
          defaultCustomizationTemplateId: true,
        _count: { select: { variants: true, images: true, productionMethods: true } },
          variants: { select: { status: true, customizationTemplateId: true }, take: 500 },
        },
      });
      if (!current) throw new AdminAuthError("NOT_FOUND", "The product could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);
      if (current.status !== "DRAFT") throw new AdminAuthError("INVALID_REQUEST", "Only draft products can be activated.", 400);

      const readiness = toActivationReadiness({
        status: current.status,
        variantCount: current._count.variants,
        activeVariantCount: current.variants.filter((variant) => variant.status === "ACTIVE").length,
        activeVariantUsableCount: current.customizationEligible ? current.variants.filter((variant) => variant.status === "ACTIVE" && (Boolean(current.defaultCustomizationTemplateId) || Boolean(variant.customizationTemplateId))).length : current.variants.filter((variant) => variant.status === "ACTIVE").length,
        imageCount: current._count.images,
        productionMethodCount: current._count.productionMethods,
        customizationEligible: current.customizationEligible,
        defaultTemplateAssigned: Boolean(current.defaultCustomizationTemplateId),
      });
      if (!readiness.ready) throw new AdminAuthError("INVALID_REQUEST", `Product is not ready for activation: ${readiness.blockers.join(" ")}`, 400);

      const updated = await tx.product.updateMany({
        where: { id: productId, version: expectedVersion, status: "DRAFT" },
        data: { status: "ACTIVE", version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);

      const nextVersion = expectedVersion + 1;
      await recordAuditEvent(tx as never, principal, {
        action: "catalog.product_activated",
        resourceType: "Product",
        resourceId: productId,
        metadata: { productId, previousVersion: expectedVersion, newVersion: nextVersion },
      });

      return Object.freeze({ id: productId, status: "ACTIVE" as const, version: nextVersion });
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    throw new AdminAuthError("ADMIN_UNAVAILABLE", "The product could not be activated.", 503);
  }
}

async function transitionProductStatus(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; expectedVersion: number; expectedCurrentStatus: ProductStatus; nextStatus: ProductStatus; auditAction: string; successErrorMessage: string; }) {
  try {
    const productId = input.productId.trim();
    if (!productId) throw new AdminAuthError("INVALID_REQUEST", "Product ID is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Product version is invalid.", 400);

    return await database.$transaction(async (tx) => {
      const current = await tx.product.findUnique({ where: { id: productId }, select: { id: true, status: true, version: true } });
      if (!current) throw new AdminAuthError("NOT_FOUND", "The product could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);
      if (current.status !== input.expectedCurrentStatus) throw new AdminAuthError("INVALID_REQUEST", `Only ${input.expectedCurrentStatus.toLowerCase()} products can be ${input.nextStatus.toLowerCase()}.`, 400);

      const updated = await tx.product.updateMany({ where: { id: productId, version: expectedVersion, status: input.expectedCurrentStatus }, data: { status: input.nextStatus, version: { increment: 1 } } });
      if (updated.count !== 1) throw new AdminAuthError("STALE_PRODUCT", "This product changed after you opened it. Reload the latest version before saving.", 409);

      const nextVersion = expectedVersion + 1;
      await recordAuditEvent(tx as never, principal, {
        action: input.auditAction,
        resourceType: "Product",
        resourceId: productId,
        metadata: { productId, previousStatus: input.expectedCurrentStatus, newStatus: input.nextStatus, previousVersion: expectedVersion, newVersion: nextVersion },
      });
      return Object.freeze({ id: productId, status: input.nextStatus, version: nextVersion }) as ProductLifecycleResult;
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    throw new AdminAuthError("ADMIN_UNAVAILABLE", input.successErrorMessage, 503);
  }
}

export async function archiveProduct(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; expectedVersion: number }) {
  return transitionProductStatus(database, principal, { ...input, expectedCurrentStatus: "ACTIVE", nextStatus: "ARCHIVED", auditAction: "catalog.product_archived", successErrorMessage: "The product could not be archived." });
}

export async function restoreProductToDraft(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; expectedVersion: number }) {
  return transitionProductStatus(database, principal, { ...input, expectedCurrentStatus: "ARCHIVED", nextStatus: "DRAFT", auditAction: "catalog.product_restored", successErrorMessage: "The product could not be restored." });
}

async function transitionVariantStatus(
  database: CatalogDatabase,
  principal: AdminPrincipal,
  input: { productId: string; variantId: string; expectedVersion: number; expectedCurrentStatuses: readonly ("ACTIVE" | "DRAFT" | "DISCONTINUED")[]; nextStatus: "ACTIVE" | "DISCONTINUED"; auditAction: string; successErrorMessage: string; },
) {
  try {
    const productId = input.productId.trim();
    const variantId = input.variantId.trim();
    if (!productId || !variantId) throw new AdminAuthError("INVALID_REQUEST", "Variant identity is invalid.", 400);
    const expectedVersion = Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 ? input.expectedVersion : NaN;
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new AdminAuthError("INVALID_REQUEST", "Variant version is invalid.", 400);

    return await database.$transaction(async (tx) => {
      const current = await tx.productVariant.findUnique({ where: { id: variantId }, select: { id: true, productId: true, status: true, version: true } });
      if (!current || current.productId !== productId) throw new AdminAuthError("NOT_FOUND", "The variant could not be found.", 404);
      if (current.version !== expectedVersion) throw new AdminAuthError("STALE_VARIANT", "This variant changed after you opened it. Reload the latest version before saving.", 409);
      if (!input.expectedCurrentStatuses.includes(current.status as (typeof input.expectedCurrentStatuses)[number])) throw new AdminAuthError("INVALID_REQUEST", `Only ${input.expectedCurrentStatuses.map((status) => status.toLowerCase()).join(" or ")} variants can be ${input.nextStatus.toLowerCase()}.`, 400);

      const updated = await tx.productVariant.updateMany({ where: { id: variantId, productId, version: expectedVersion, status: { in: [...input.expectedCurrentStatuses] } }, data: { status: input.nextStatus, version: { increment: 1 } } });
      if (updated.count !== 1) throw new AdminAuthError("STALE_VARIANT", "This variant changed after you opened it. Reload the latest version before saving.", 409);

      const nextVersion = expectedVersion + 1;
      await recordAuditEvent(tx as never, principal, {
        action: input.auditAction,
        resourceType: "ProductVariant",
        resourceId: variantId,
        metadata: { productId, variantId, previousStatus: current.status, newStatus: input.nextStatus, previousVersion: expectedVersion, newVersion: nextVersion },
      });
      return Object.freeze({ id: variantId, productId, status: input.nextStatus, version: nextVersion }) as VariantLifecycleResult;
    });
  } catch (error) {
    if (error instanceof AdminAuthError) throw error;
    throw new AdminAuthError("ADMIN_UNAVAILABLE", input.successErrorMessage, 503);
  }
}

export async function activateVariant(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; variantId: string; expectedVersion: number }) {
  return transitionVariantStatus(database, principal, { ...input, expectedCurrentStatuses: ["DRAFT", "DISCONTINUED"], nextStatus: "ACTIVE", auditAction: "catalog.variant_activated", successErrorMessage: "The variant could not be activated." });
}

export async function deactivateVariant(database: CatalogDatabase, principal: AdminPrincipal, input: { productId: string; variantId: string; expectedVersion: number }) {
  return transitionVariantStatus(database, principal, { ...input, expectedCurrentStatuses: ["ACTIVE"], nextStatus: "DISCONTINUED", auditAction: "catalog.variant_deactivated", successErrorMessage: "The variant could not be deactivated." });
}
