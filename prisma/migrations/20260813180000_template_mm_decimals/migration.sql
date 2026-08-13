-- Preserve canonical physical template dimensions, including fractional millimetres.
ALTER TABLE "ProductCustomizationTemplate"
  ALTER COLUMN "physicalWidthMm" TYPE DECIMAL(10, 3) USING "physicalWidthMm"::DECIMAL(10, 3),
  ALTER COLUMN "physicalHeightMm" TYPE DECIMAL(10, 3) USING "physicalHeightMm"::DECIMAL(10, 3);

ALTER TABLE "CustomizationPrintArea"
  ALTER COLUMN "physicalWidthMm" TYPE DECIMAL(10, 3) USING "physicalWidthMm"::DECIMAL(10, 3),
  ALTER COLUMN "physicalHeightMm" TYPE DECIMAL(10, 3) USING "physicalHeightMm"::DECIMAL(10, 3);
