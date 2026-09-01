import "server-only";
import { prisma } from "@/lib/prisma";
import { AdminAuthError } from "../auth/errors";
import type { AdminPrincipal } from "../auth/types";
import { recordAuditEvent } from "../audit";
export type TemplateAssignmentAuditDto = Readonly<{
  productId: string;
  productName: string;
  productFamily: string;
  variantId: string;
  sku: string;
  color: string;
  size: string;
  source: "VARIANT_OVERRIDE" | "PRODUCT_DEFAULT" | "UNASSIGNED";
  template: {
    id: string;
    key: string;
    version: number;
    displayName: string;
    productFamily: string;
  } | null;
}>;
export async function listTemplateAssignmentAudit(): Promise<
  TemplateAssignmentAuditDto[]
> {
  const rows = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      productFamily: true,
      defaultCustomizationTemplate: {
        select: {
          id: true,
          templateKey: true,
          version: true,
          displayName: true,
          productFamily: true,
        },
      },
      variants: {
        select: {
          id: true,
          sku: true,
          color: true,
          size: true,
          customizationTemplate: {
            select: {
              id: true,
              templateKey: true,
              version: true,
              displayName: true,
              productFamily: true,
            },
          },
        },
        orderBy: { sku: "asc" },
        take: 500,
      },
    },
    orderBy: { name: "asc" },
    take: 100,
  });
  return rows.flatMap((product) =>
    product.variants.map((variant) => {
      const template =
        variant.customizationTemplate ?? product.defaultCustomizationTemplate;
      return {
        productId: product.id,
        productName: product.name,
        productFamily: product.productFamily,
        variantId: variant.id,
        sku: variant.sku,
        color: variant.color ?? "",
        size: variant.size ?? "",
        source: variant.customizationTemplate
          ? "VARIANT_OVERRIDE"
          : product.defaultCustomizationTemplate
            ? "PRODUCT_DEFAULT"
            : "UNASSIGNED",
        template: template
          ? {
              id: template.id,
              key: template.templateKey,
              version: template.version,
              displayName: template.displayName,
              productFamily: template.productFamily,
            }
          : null,
      };
    }),
  );
}

export async function loadCustomizationAssignmentContext(templateId: string) {
  const [template, products, variants] = await prisma.$transaction([
    prisma.productCustomizationTemplate.findUnique({
      where: { id: templateId },
      select: {
        id: true,
        templateKey: true,
        version: true,
        displayName: true,
        productFamily: true,
        orientation: true,
        physicalWidthMm: true,
        physicalHeightMm: true,
        decorationMethod: true,
        printAreas: {
          select: {
            id: true,
            printAreaKey: true,
            displayName: true,
            surfaceKey: true,
            physicalWidthMm: true,
            physicalHeightMm: true,
            normalizedBounds: true,
            allowedLayerTypes: true,
            outputRequirements: true,
            safeZone: true,
            bleedZone: true,
          },
          orderBy: { sortOrder: "asc" },
        },
        defaultForProducts: {
          select: {
            id: true,
            name: true,
            slug: true,
            customizationEligible: true,
            productFamily: true,
            defaultCustomizationTemplateId: true,
          },
          take: 100,
        },
        overrideForVariants: {
          select: {
            id: true,
            sku: true,
            color: true,
            size: true,
            productId: true,
            product: {
              select: {
                name: true,
                slug: true,
                defaultCustomizationTemplateId: true,
              },
            },
            customizationTemplateId: true,
          },
          take: 100,
        },
      },
    }),
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        customizationEligible: true,
        productFamily: true,
        defaultCustomizationTemplateId: true,
      },
      orderBy: { name: "asc" },
      take: 200,
    }),
    prisma.productVariant.findMany({
      select: {
        id: true,
        sku: true,
        color: true,
        size: true,
        productId: true,
        customizationTemplateId: true,
        product: {
          select: {
            name: true,
            slug: true,
            defaultCustomizationTemplateId: true,
          },
        },
      },
      orderBy: { sku: "asc" },
      take: 500,
    }),
  ]);
  if (!template) return null;
  return {
    template,
    products: products.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      customizable: product.customizationEligible,
      family: product.productFamily,
      defaultTemplateId: product.defaultCustomizationTemplateId,
    })),
    variants: variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      color: variant.color ?? "",
      size: variant.size ?? "",
      productId: variant.productId,
      productName: variant.product.name,
      productSlug: variant.product.slug,
      effectiveTemplateId: variant.customizationTemplateId,
      defaultTemplateId: variant.product.defaultCustomizationTemplateId,
    })),
  };
}

type AssignmentTx = Pick<
  typeof prisma,
  "product" | "productCustomizationTemplate" | "productVariant"
>;

async function requireProductAndTemplate(
  tx: AssignmentTx,
  productId: string,
  templateId: string,
) {
  const [product, template] = await Promise.all([
    tx.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        customizationEligible: true,
        productFamily: true,
      },
    }),
    tx.productCustomizationTemplate.findUnique({
      where: { id: templateId },
      select: {
        id: true,
        templateKey: true,
        version: true,
        displayName: true,
        productFamily: true,
      },
    }),
  ]);
  if (!product)
    throw new AdminAuthError("NOT_FOUND", "Product was not found.", 404);
  if (!template)
    throw new AdminAuthError(
      "NOT_FOUND",
      "Customization Template was not found.",
      404,
    );
  if (!product.customizationEligible)
    throw new AdminAuthError(
      "CONFLICT",
      "Product is not customization-eligible.",
      409,
    );
  if (product.productFamily !== template.productFamily)
    throw new AdminAuthError(
      "CONFLICT",
      "Template family is incompatible with this product.",
      409,
    );
  return { product, template };
}

export async function assignProductCustomizationTemplate(
  principal: AdminPrincipal,
  productId: string,
  templateId: string,
) {
  return prisma.$transaction(async (tx) => {
    const { product, template } = await requireProductAndTemplate(
      tx,
      productId,
      templateId,
    );
    await tx.product.update({
      where: { id: product.id },
      data: { defaultCustomizationTemplateId: template.id },
    });
    await recordAuditEvent(tx as never, principal, {
      action: "customization.product_default_assigned",
      resourceType: "Product",
      resourceId: product.id,
      metadata: {
        productId: product.id,
        templateId: template.id,
        templateKey: template.templateKey,
        version: template.version,
      },
    });
  });
}

export async function assignVariantCustomizationTemplate(
  principal: AdminPrincipal,
  productId: string,
  variantId: string,
  templateId: string | null,
) {
  return prisma.$transaction(async (tx) => {
    const variant = await tx.productVariant.findFirst({
      where: { id: variantId, productId },
      select: { id: true, sku: true, customizationTemplateId: true },
    });
    if (!variant)
      throw new AdminAuthError("NOT_FOUND", "Variant was not found.", 404);
    if (templateId === null) {
      await tx.productVariant.update({
        where: { id: variant.id },
        data: { customizationTemplateId: null },
      });
      await recordAuditEvent(tx as never, principal, {
        action: "customization.variant_override_removed",
        resourceType: "ProductVariant",
        resourceId: variant.id,
        metadata: { productId, variantId: variant.id, sku: variant.sku },
      });
      return;
    }
    const { template } = await requireProductAndTemplate(
      tx,
      productId,
      templateId,
    );
    await tx.productVariant.update({
      where: { id: variant.id },
      data: { customizationTemplateId: template.id },
    });
    await recordAuditEvent(tx as never, principal, {
      action: "customization.variant_override_assigned",
      resourceType: "ProductVariant",
      resourceId: variant.id,
      metadata: {
        productId,
        variantId: variant.id,
        sku: variant.sku,
        templateId: template.id,
        templateKey: template.templateKey,
        version: template.version,
      },
    });
  });
}
