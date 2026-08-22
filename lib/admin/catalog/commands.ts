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
