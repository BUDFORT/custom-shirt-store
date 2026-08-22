import "server-only";
import { prisma } from "@/lib/prisma";
import type { ProductProductionMethodDto, ProductionMethodDto } from "./types.ts";

export async function listProductionMethods(): Promise<ProductionMethodDto[]> {
  const rows = await prisma.productionMethod.findMany({ select:{id:true,code:true,name:true,description:true,active:true}, orderBy:[{active:"desc"},{name:"asc"}], take:100 });
  return rows.map((row) => Object.freeze(row));
}

export async function listProductProductionMethods(productId: string): Promise<ProductProductionMethodDto[]> {
  const rows = await prisma.productProductionMethod.findMany({ where:{productId}, select:{productionMethod:{select:{id:true,code:true,name:true}},isDefault:true}, orderBy:{productionMethod:{name:"asc"}}, take:50 });
  return rows.map((row) => Object.freeze({ id:row.productionMethod.id, code:row.productionMethod.code, name:row.productionMethod.name, isDefault:row.isDefault }));
}
