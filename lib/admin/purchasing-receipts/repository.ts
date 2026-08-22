import "server-only";
import {prisma} from "@/lib/prisma";
export const purchasingReceiptRepository={
  async list(){return prisma.purchaseReceipt.findMany({select:{id:true,receiptNumber:true,supplierName:true,supplierReference:true,receivedAt:true,createdBy:true,_count:{select:{lines:true}}},orderBy:{receivedAt:"desc"},take:100});},
  async detail(id:string){return prisma.purchaseReceipt.findUnique({where:{id},include:{lines:{orderBy:{createdAt:"asc"},include:{productVariant:{select:{sku:true,color:true,size:true,product:{select:{name:true}}}},inventoryTransaction:{select:{id:true,balanceAfter:true,quantityDelta:true}}}}}});}
};
