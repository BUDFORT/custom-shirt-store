import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, ProductStatus, ProductShippingClass, ProductTaxClass, VariantStatus } from "../lib/generated/prisma/client.ts";
import { products } from "../lib/products.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to seed the database.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const code = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 12);
const areas=(entries:Array<[string,string,number,number]>)=>entries.map(([printAreaKey,displayName,physicalWidthMm,physicalHeightMm],sortOrder)=>({printAreaKey,displayName,surfaceKey:printAreaKey,physicalWidthMm,physicalHeightMm,normalizedBounds:{x:0,y:0,width:100,height:100},allowedLayerTypes:["ARTWORK"],sortOrder}));
async function template(templateKey:string,productFamily:"APPAREL"|"PRINTED_PACKAGING"|"BANNER"|"DTF_TRANSFER",displayName:string,width:number,height:number,orientation:"PORTRAIT"|"LANDSCAPE",decorationMethod:string,printAreas:ReturnType<typeof areas>){const row=await prisma.productCustomizationTemplate.upsert({where:{templateKey_version:{templateKey,version:1}},update:{displayName,physicalWidthMm:width,physicalHeightMm:height,orientation,decorationMethod,outputMetadata:{bleedStatus:"PENDING_WHERE_NOT_APPROVED"},customerMockups:{status:"PENDING_2D_COMPOSITOR"}},create:{templateKey,version:1,productFamily,displayName,physicalWidthMm:width,physicalHeightMm:height,orientation,decorationMethod,outputMetadata:{bleedStatus:"PENDING_WHERE_NOT_APPROVED"},customerMockups:{status:"PENDING_2D_COMPOSITOR"}}});for(const area of printAreas)await prisma.customizationPrintArea.upsert({where:{templateId_printAreaKey:{templateId:row.id,printAreaKey:area.printAreaKey}},update:area,create:{templateId:row.id,...area}});return row;}

async function main() {
  const apparel=await template("apparel-standard","APPAREL","Standard apparel",254,304.8,"PORTRAIT","DTF",areas([["left-chest-v1","Left Chest",76.2,76.2],["center-front-v1","Center Front",228.6,254],["full-front-v1","Full Front",254,304.8]]));
  await template("mylar-4x5","PRINTED_PACKAGING","Mylar 4 x 5",101.6,127,"PORTRAIT","PRINTED_PACKAGING",areas([["mylar-front-4x5-v1","Front",101.6,127],["mylar-back-4x5-v1","Back",101.6,127]]));
  await template("mylar-5x8","PRINTED_PACKAGING","Mylar 5 x 8",127,203.2,"PORTRAIT","PRINTED_PACKAGING",areas([["mylar-front-5x8-v1","Front",127,203.2],["mylar-back-5x8-v1","Back",127,203.2]]));
  await template("banner-24x36","BANNER","Banner 24 x 36",609.6,914.4,"PORTRAIT","BANNER",areas([["banner-24x36-v1","Full Banner",609.6,914.4]]));
  await template("banner-24x72","BANNER","Banner 24 x 72",609.6,1828.8,"PORTRAIT","BANNER",areas([["banner-24x72-v1","Full Banner",609.6,1828.8]]));
  await template("dtf-transfer-v1","DTF_TRANSFER","DTF Transfer",297.18,419.1,"PORTRAIT","DTF",areas([["dtf-transfer-v1","Transfer Area",297.18,419.1]]));
  for (const demo of products) {
    const categorySlug = code(demo.category).toLowerCase();
    const category = await prisma.category.upsert({ where: { slug: categorySlug }, update: { name: demo.category }, create: { slug: categorySlug, name: demo.category } });
    const product = await prisma.product.upsert({
      where: { slug: demo.slug },
      update: { categoryId: category.id, name: demo.name, description: demo.description, fit: demo.fit, details: demo.details, art: demo.art, accent: demo.accent, status: ProductStatus.ACTIVE, customizationEligible: true, shippingClass: ProductShippingClass.APPAREL, taxClass: ProductTaxClass.APPAREL, productFamily: "APPAREL", defaultCustomizationTemplateId:apparel.id },
      create: { categoryId: category.id, slug: demo.slug, name: demo.name, description: demo.description, fit: demo.fit, details: demo.details, art: demo.art, accent: demo.accent, status: ProductStatus.ACTIVE, customizationEligible: true, shippingClass: ProductShippingClass.APPAREL, taxClass: ProductTaxClass.APPAREL, productFamily: "APPAREL", defaultCustomizationTemplateId:apparel.id },
    });
    for (const color of demo.colors) for (const size of demo.sizes) {
      const sku = `TF-${code(demo.slug).slice(0, 10)}-${code(color.name)}-${code(size)}`;
      const variant = await prisma.productVariant.upsert({
        where: { sku }, update: { productId: product.id, size, color: color.name, colorHex: color.hex, priceCents: demo.price * 100, status: VariantStatus.ACTIVE },
        create: { productId: product.id, sku, size, color: color.name, colorHex: color.hex, priceCents: demo.price * 100, status: VariantStatus.ACTIVE },
      });
      await prisma.inventory.upsert({ where: { productVariantId: variant.id }, update: {}, create: { productVariantId: variant.id, quantity: 12, lowStockThreshold: 3 } });
    }
  }
  console.log(`Seeded ${products.length} demo products and their color/size variants.`);
  console.log("Catalog image rows were intentionally not seeded; CSS product visuals remain the fallback.");
}

main().finally(() => prisma.$disconnect());
