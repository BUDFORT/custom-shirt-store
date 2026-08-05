import "server-only";import { prisma } from "../prisma.ts";
const checkoutVariantSelect={id:true,sku:true,color:true,size:true,priceCents:true,status:true,inventory:{select:{quantity:true}},product:{select:{id:true,slug:true,name:true,status:true}}} as const;
export type CheckoutVariantRecord=Awaited<ReturnType<typeof prisma.productVariant.findMany<{where:{id:{in:string[]}};select:typeof checkoutVariantSelect}>>>[number];
export type CheckoutRepository={findVariantsByIds(ids:string[]):Promise<CheckoutVariantRecord[]>};
export const prismaCheckoutRepository:CheckoutRepository={findVariantsByIds:(ids)=>prisma.productVariant.findMany({where:{id:{in:ids}},select:checkoutVariantSelect})};
