CREATE TYPE "ProductFamily" AS ENUM ('APPAREL', 'PRINTED_PACKAGING', 'BANNER', 'STICKER', 'DTF_TRANSFER');
CREATE TYPE "CustomizationOrientation" AS ENUM ('PORTRAIT', 'LANDSCAPE', 'SQUARE');

CREATE TABLE "ProductCustomizationTemplate" (
  "id" TEXT NOT NULL,
  "templateKey" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "productFamily" "ProductFamily" NOT NULL,
  "displayName" TEXT NOT NULL,
  "physicalWidthMm" INTEGER NOT NULL,
  "physicalHeightMm" INTEGER NOT NULL,
  "orientation" "CustomizationOrientation" NOT NULL,
  "decorationMethod" TEXT NOT NULL,
  "outputMetadata" JSONB,
  "customerMockups" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductCustomizationTemplate_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CustomizationPrintArea" (
  "id" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "printAreaKey" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "surfaceKey" TEXT NOT NULL,
  "physicalWidthMm" INTEGER NOT NULL,
  "physicalHeightMm" INTEGER NOT NULL,
  "normalizedBounds" JSONB NOT NULL,
  "safeZone" JSONB,
  "bleedZone" JSONB,
  "allowedLayerTypes" JSONB NOT NULL,
  "maxArtworkWidthMm" INTEGER,
  "maxArtworkHeightMm" INTEGER,
  "outputRequirements" JSONB,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomizationPrintArea_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Product" ADD COLUMN "productFamily" "ProductFamily" NOT NULL DEFAULT 'APPAREL', ADD COLUMN "defaultCustomizationTemplateId" TEXT;
ALTER TABLE "ProductVariant" ADD COLUMN "customizationTemplateId" TEXT;
ALTER TABLE "Design" ADD COLUMN "customizationTemplateId" TEXT;
CREATE UNIQUE INDEX "ProductCustomizationTemplate_templateKey_version_key" ON "ProductCustomizationTemplate"("templateKey", "version");
CREATE INDEX "ProductCustomizationTemplate_productFamily_templateKey_idx" ON "ProductCustomizationTemplate"("productFamily", "templateKey");
CREATE UNIQUE INDEX "CustomizationPrintArea_templateId_printAreaKey_key" ON "CustomizationPrintArea"("templateId", "printAreaKey");
CREATE INDEX "CustomizationPrintArea_templateId_sortOrder_idx" ON "CustomizationPrintArea"("templateId", "sortOrder");
CREATE INDEX "Product_defaultCustomizationTemplateId_idx" ON "Product"("defaultCustomizationTemplateId");
CREATE INDEX "ProductVariant_customizationTemplateId_idx" ON "ProductVariant"("customizationTemplateId");
CREATE INDEX "Design_customizationTemplateId_idx" ON "Design"("customizationTemplateId");
ALTER TABLE "Product" ADD CONSTRAINT "Product_defaultCustomizationTemplateId_fkey" FOREIGN KEY ("defaultCustomizationTemplateId") REFERENCES "ProductCustomizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_customizationTemplateId_fkey" FOREIGN KEY ("customizationTemplateId") REFERENCES "ProductCustomizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Design" ADD CONSTRAINT "Design_customizationTemplateId_fkey" FOREIGN KEY ("customizationTemplateId") REFERENCES "ProductCustomizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomizationPrintArea" ADD CONSTRAINT "CustomizationPrintArea_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProductCustomizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
