import "server-only";
import { prisma } from "../prisma.ts";

const validationSelect = {
  id:true, sku:true, color:true, colorHex:true, size:true, priceCents:true, status:true,
  inventory:{select:{quantity:true,lowStockThreshold:true}},
  images:{select:{url:true,altText:true},orderBy:{position:"asc" as const},take:1},
  product:{select:{id:true,slug:true,name:true,status:true,art:true,accent:true,category:{select:{name:true}},images:{where:{role:"CARD" as const},select:{url:true,altText:true},orderBy:{position:"asc" as const},take:1}}},
} as const;

export type ValidationVariantRecord = Awaited<ReturnType<typeof prisma.productVariant.findUnique<{where:{id:string};select:typeof validationSelect}>>>;

export type CartValidationRepository = {
  findVariantById(id:string): Promise<ValidationVariantRecord>;
  findVariantsByIds(ids:string[]): Promise<NonNullable<ValidationVariantRecord>[]>;
  findLegacyVariants(inputs:Array<{productSlug:string;color:string;size:string}>): Promise<NonNullable<ValidationVariantRecord>[]>;
};

export const prismaCartValidationRepository: CartValidationRepository = {
  findVariantById: (id) => prisma.productVariant.findUnique({ where:{id}, select:validationSelect }),
  findVariantsByIds: (ids) => prisma.productVariant.findMany({ where:{id:{in:ids}}, select:validationSelect }),
  findLegacyVariants: (inputs) => prisma.productVariant.findMany({ where:{OR:inputs.map(({productSlug,color,size})=>({product:{slug:productSlug},color,size}))}, select:validationSelect }),
};
