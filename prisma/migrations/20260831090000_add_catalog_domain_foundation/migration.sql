-- Additive production-catalog domain foundation. No existing catalog data is seeded.
ALTER TYPE "ProductFamily" ADD VALUE IF NOT EXISTS 'LARGE_FORMAT_PRINT';
ALTER TYPE "ProductFamily" ADD VALUE IF NOT EXISTS 'STICKER_DECAL';
ALTER TYPE "ProductFamily" ADD VALUE IF NOT EXISTS 'ACCESSORY';

CREATE TYPE "ProductType" AS ENUM (
  'UNSPECIFIED', 'TSHIRT', 'HOODIE', 'SWEATSHIRT', 'LONG_SLEEVE', 'TANK_TOP', 'YOUTH_SHIRT',
  'MYLAR_BAG', 'POSTER', 'CANVAS_PRINT', 'BANNER', 'PHOTO_ART_PRINT',
  'STICKER', 'PRODUCT_LABEL', 'DECAL',
  'DTF_GANG_SHEET', 'CUSTOM_DTF_TRANSFER', 'LOGO_TRANSFER_SHEET', 'TOTE_BAG'
);
CREATE TYPE "ProductOptionValueType" AS ENUM ('ENUM', 'TEXT', 'INTEGER', 'DECIMAL', 'DIMENSION');
CREATE TYPE "InventoryPolicy" AS ENUM ('TRACKED', 'MADE_TO_ORDER', 'UNLIMITED');

ALTER TABLE "Product"
  ADD COLUMN "productType" "ProductType" NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN "inventoryPolicy" "InventoryPolicy" NOT NULL DEFAULT 'TRACKED';
ALTER TABLE "ProductVariant"
  ALTER COLUMN "size" DROP NOT NULL,
  ALTER COLUMN "color" DROP NOT NULL,
  ALTER COLUMN "colorHex" DROP NOT NULL,
  ADD COLUMN "optionSignature" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "commercialSnapshot" JSONB;

CREATE TABLE "ProductOptionDefinition" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "valueType" "ProductOptionValueType" NOT NULL,
  "required" BOOLEAN NOT NULL DEFAULT false,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "unit" TEXT,
  "allowedValues" JSONB,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductOptionDefinition_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ProductVariantOptionValue" (
  "id" TEXT NOT NULL,
  "productVariantId" TEXT NOT NULL,
  "optionDefinitionId" TEXT NOT NULL,
  "canonicalValue" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductVariantOptionValue_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ProductVariantPrintArea" (
  "productVariantId" TEXT NOT NULL,
  "customizationPrintAreaId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductVariantPrintArea_pkey" PRIMARY KEY ("productVariantId", "customizationPrintAreaId")
);
CREATE TABLE "ProductVariantPrintAreaPrice" (
  "id" TEXT NOT NULL,
  "productVariantId" TEXT NOT NULL,
  "customizationPrintAreaId" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductVariantPrintAreaPrice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductVariant_productId_optionSignature_key" ON "ProductVariant"("productId", "optionSignature");
CREATE INDEX "Product_productFamily_productType_idx" ON "Product"("productFamily", "productType");
CREATE UNIQUE INDEX "ProductOptionDefinition_productId_key_key" ON "ProductOptionDefinition"("productId", "key");
CREATE INDEX "ProductOptionDefinition_productId_displayOrder_idx" ON "ProductOptionDefinition"("productId", "displayOrder");
CREATE UNIQUE INDEX "ProductVariantOptionValue_productVariantId_optionDefinitionId_key" ON "ProductVariantOptionValue"("productVariantId", "optionDefinitionId");
CREATE INDEX "ProductVariantOptionValue_optionDefinitionId_canonicalValue_idx" ON "ProductVariantOptionValue"("optionDefinitionId", "canonicalValue");
CREATE INDEX "ProductVariantPrintArea_customizationPrintAreaId_idx" ON "ProductVariantPrintArea"("customizationPrintAreaId");
CREATE UNIQUE INDEX "ProductVariantPrintAreaPrice_productVariantId_customizationPrintAreaId_key" ON "ProductVariantPrintAreaPrice"("productVariantId", "customizationPrintAreaId");
CREATE INDEX "ProductVariantPrintAreaPrice_productVariantId_active_idx" ON "ProductVariantPrintAreaPrice"("productVariantId", "active");

ALTER TABLE "ProductOptionDefinition" ADD CONSTRAINT "ProductOptionDefinition_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductVariantOptionValue" ADD CONSTRAINT "ProductVariantOptionValue_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductVariantOptionValue" ADD CONSTRAINT "ProductVariantOptionValue_optionDefinitionId_fkey" FOREIGN KEY ("optionDefinitionId") REFERENCES "ProductOptionDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductVariantPrintArea" ADD CONSTRAINT "ProductVariantPrintArea_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductVariantPrintArea" ADD CONSTRAINT "ProductVariantPrintArea_customizationPrintAreaId_fkey" FOREIGN KEY ("customizationPrintAreaId") REFERENCES "CustomizationPrintArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductVariantPrintAreaPrice" ADD CONSTRAINT "ProductVariantPrintAreaPrice_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductVariantPrintAreaPrice" ADD CONSTRAINT "ProductVariantPrintAreaPrice_customizationPrintAreaId_fkey" FOREIGN KEY ("customizationPrintAreaId") REFERENCES "CustomizationPrintArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Compatibility backfill: existing apparel SKUs retain their color/size semantics
-- as generic options. The deterministic IDs are migration-owned, not user input.
INSERT INTO "ProductOptionDefinition" ("id", "productId", "key", "label", "valueType", "required", "displayOrder", "active", "updatedAt")
SELECT 'catalog-option-color-' || p."id", p."id", 'color', 'Color', 'ENUM', true, 0, true, CURRENT_TIMESTAMP
FROM "Product" p
WHERE p."productFamily" = 'APPAREL'
  AND EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p."id")
ON CONFLICT ("productId", "key") DO NOTHING;

INSERT INTO "ProductOptionDefinition" ("id", "productId", "key", "label", "valueType", "required", "displayOrder", "active", "updatedAt")
SELECT 'catalog-option-size-' || p."id", p."id", 'size', 'Size', 'ENUM', true, 1, true, CURRENT_TIMESTAMP
FROM "Product" p
WHERE p."productFamily" = 'APPAREL'
  AND EXISTS (SELECT 1 FROM "ProductVariant" v WHERE v."productId" = p."id")
ON CONFLICT ("productId", "key") DO NOTHING;

INSERT INTO "ProductVariantOptionValue" ("id", "productVariantId", "optionDefinitionId", "canonicalValue", "value", "updatedAt")
SELECT 'catalog-option-value-color-' || v."id", v."id", d."id", upper(coalesce(v."color", '')), jsonb_build_object('label', coalesce(v."color", ''), 'hex', coalesce(v."colorHex", '')), CURRENT_TIMESTAMP
FROM "ProductVariant" v
JOIN "Product" p ON p."id" = v."productId" AND p."productFamily" = 'APPAREL'
JOIN "ProductOptionDefinition" d ON d."productId" = p."id" AND d."key" = 'color'
ON CONFLICT ("productVariantId", "optionDefinitionId") DO NOTHING;

INSERT INTO "ProductVariantOptionValue" ("id", "productVariantId", "optionDefinitionId", "canonicalValue", "value", "updatedAt")
SELECT 'catalog-option-value-size-' || v."id", v."id", d."id", upper(coalesce(v."size", '')), to_jsonb(coalesce(v."size", '')), CURRENT_TIMESTAMP
FROM "ProductVariant" v
JOIN "Product" p ON p."id" = v."productId" AND p."productFamily" = 'APPAREL'
JOIN "ProductOptionDefinition" d ON d."productId" = p."id" AND d."key" = 'size'
ON CONFLICT ("productVariantId", "optionDefinitionId") DO NOTHING;

UPDATE "ProductVariant" v
SET "optionSignature" = md5('color=' || upper(coalesce(v."color", '')) || '|size=' || upper(coalesce(v."size", '')))
FROM "Product" p
WHERE p."id" = v."productId" AND p."productFamily" = 'APPAREL' AND v."optionSignature" IS NULL;
