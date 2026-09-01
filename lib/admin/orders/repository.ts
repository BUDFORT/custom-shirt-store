import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isOrderNumberSearch, isStripeSessionSearch } from "./search.ts";
import type { AdminOrderDetailDto, AdminOrderListDto, AdminOrderQuery } from "./types.ts";
import { durableOrderPaymentRecordWhere } from "../../orders/durable-order.ts";

const mask = (value: string | null) => value ? `${value.slice(0, 8)}…${value.slice(-4)}` : null;
const listSelect = { id:true, orderNumber:true, createdAt:true, placedAt:true, email:true, customerName:true, status:true, fulfillmentStatus:true, totalCents:true, currency:true, version:true, _count:{select:{items:true}} } as const;
const addressSelect = { recipient:true, line1:true, line2:true, city:true, region:true, postalCode:true, countryCode:true } as const;
const detailSelect = {
  orderNumber:true, createdAt:true, updatedAt:true, placedAt:true, email:true, customerName:true, customerPhone:true,
  status:true, fulfillmentStatus:true, fulfillmentUpdatedAt:true, version:true, currency:true, subtotalCents:true,
  discountCents:true, shippingCents:true, shippingPolicyVersion:true, shippingServiceId:true, shippingServiceName:true,
  merchandiseSubtotalAfterDiscountCents:true, shippingDestinationCountryCode:true, shippingDestinationRegion:true,
  taxCents:true, taxPolicyVersion:true, taxProvider:true, taxStatus:true, taxSnapshot:true, totalCents:true, stripeCheckoutSessionId:true, stripePaymentIntentId:true,
  shippingAddress:{select:addressSelect}, billingAddress:{select:addressSelect},
  items:{select:{id:true,skuSnapshot:true,productNameSnapshot:true,variantDescriptionSnapshot:true,unitPriceCents:true,quantity:true,lineTotalCents:true,designId:true,designVersion:true,designSnapshot:true,assetReferences:{select:{id:true,sourceAssetId:true,sha256:true,sourceDesignId:true,sourceDesignVersion:true,designSnapshotHash:true,logicalKey:true}}},orderBy:{createdAt:"asc" as const}},
  paymentEvent:{select:{eventType:true,processedAt:true}},
  fulfillmentEvents:{select:{fromStatus:true,toStatus:true,actorSubject:true,orderVersion:true,createdAt:true},orderBy:{createdAt:"asc" as const}},
  shipments:{select:{carrier:true,trackingNumber:true,trackingUrl:true,shippedAt:true},orderBy:[{shippedAt:"asc"},{id:"asc"}] as Prisma.OrderShipmentOrderByWithRelationInput[]},
} as const;

function whereFor(query: AdminOrderQuery): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = { paymentRecord: durableOrderPaymentRecordWhere() };
  if (query.paymentStatus) where.status = query.paymentStatus;
  if (query.fulfillmentStatus) where.fulfillmentStatus = query.fulfillmentStatus;
  if (query.from || query.toExclusive) where.createdAt = { ...(query.from?{gte:query.from}:{}), ...(query.toExclusive?{lt:query.toExclusive}:{}) };
  if (query.q) {
    if (isStripeSessionSearch(query.q)) where.stripeCheckoutSessionId = query.q;
    else if (isOrderNumberSearch(query.q)) where.orderNumber = { startsWith:query.q, mode:"insensitive" };
    else where.OR = [{email:{contains:query.q,mode:"insensitive"}},{customerName:{contains:query.q,mode:"insensitive"}},{orderNumber:{startsWith:query.q,mode:"insensitive"}}];
  }
  return where;
}

export const adminOrdersRepository = {
  async list(query: AdminOrderQuery): Promise<AdminOrderListDto> {
    const rows = await prisma.order.findMany({where:whereFor(query),select:listSelect,orderBy:[{createdAt:"desc"},{orderNumber:"desc"}],take:query.pageSize+1,...(query.after?{cursor:{orderNumber:query.after},skip:1}:{})});
    const hasMore = rows.length > query.pageSize;
    const page = rows.slice(0, query.pageSize);
    return Object.freeze({items:page.map((row)=>Object.freeze({id:row.id,orderNumber:row.orderNumber,createdAt:row.createdAt.toISOString(),placedAt:row.placedAt?.toISOString()??null,customerName:row.customerName,email:row.email,paymentStatus:row.status,fulfillmentStatus:row.fulfillmentStatus,totalCents:row.totalCents,currency:row.currency,version:row.version,itemCount:row._count.items})),nextCursor:hasMore?page.at(-1)?.orderNumber??null:null,pageSize:query.pageSize});
  },
  async detail(orderId: string): Promise<AdminOrderDetailDto | null> {
    const row = await prisma.order.findFirst({where:{id:orderId,paymentRecord:durableOrderPaymentRecordWhere()},select:detailSelect});
    if (!row) return null;
    return Object.freeze({
      orderNumber:row.orderNumber, createdAt:row.createdAt.toISOString(), updatedAt:row.updatedAt.toISOString(), placedAt:row.placedAt?.toISOString()??null,
      customer:{name:row.customerName,email:row.email,phone:row.customerPhone}, paymentStatus:row.status, fulfillmentStatus:row.fulfillmentStatus,
      fulfillmentUpdatedAt:row.fulfillmentUpdatedAt.toISOString(), version:row.version, currency:row.currency,
      totals:{subtotalCents:row.subtotalCents,discountCents:row.discountCents,shippingCents:row.shippingCents,taxCents:row.taxCents,totalCents:row.totalCents},
      shipping:{policyVersion:row.shippingPolicyVersion,serviceId:row.shippingServiceId,serviceName:row.shippingServiceName,merchandiseSubtotalAfterDiscountCents:row.merchandiseSubtotalAfterDiscountCents,destinationCountryCode:row.shippingDestinationCountryCode,destinationRegion:row.shippingDestinationRegion},
      tax:{policyVersion:row.taxPolicyVersion,provider:row.taxProvider,status:row.taxStatus,snapshot:row.taxSnapshot},
      shippingAddress:Object.freeze({...row.shippingAddress}), billingAddress:row.billingAddress?Object.freeze({...row.billingAddress}):null,
      items:row.items.map((item)=>Object.freeze({id:item.id,sku:item.skuSnapshot,productName:item.productNameSnapshot,variantDescription:item.variantDescriptionSnapshot,unitPriceCents:item.unitPriceCents,quantity:item.quantity,lineTotalCents:item.lineTotalCents})),
      stripe:{checkoutSessionIdMasked:mask(row.stripeCheckoutSessionId),paymentIntentIdMasked:mask(row.stripePaymentIntentId)},
      paymentVerification:row.paymentEvent?.processedAt?Object.freeze({eventType:row.paymentEvent.eventType,processedAt:row.paymentEvent.processedAt.toISOString()}):null,
      fulfillmentEvents:row.fulfillmentEvents.map((event)=>Object.freeze({fromStatus:event.fromStatus,toStatus:event.toStatus,actor:`${event.actorSubject.slice(0,8)}…`,orderVersion:event.orderVersion,createdAt:event.createdAt.toISOString()})),
      shipments:row.shipments.map((shipment)=>Object.freeze({...shipment,shippedAt:shipment.shippedAt.toISOString()})),
    });
  },
};

export const adminOrderSelections = { listSelect, detailSelect };
