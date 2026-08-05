import { checkedAdd, checkedMultiply } from "../../checkout/pricing/money.ts";
import { deepFreeze } from "../../checkout/order-draft.ts";
import type { OrderDraftDto } from "../../checkout/types.ts";
import { StripePaymentError } from "./errors.ts";
import type { StripeCheckoutInput } from "./types.ts";

export function projectStripeCheckout(draft:OrderDraftDto,correlationId:string):StripeCheckoutInput{if(draft.currency!=="USD"||draft.pricing.discounts.total.amountCents!==0||draft.pricing.tax.total.amountCents!==0)throw new StripePaymentError("PRICING_UNAVAILABLE","Stripe sandbox pricing is unavailable.",503);const items=draft.items.map((item)=>({productId:item.productId,variantId:item.variantId,sku:item.sku,productName:item.productName,variantDescription:`${item.color} / ${item.size}`,quantity:item.quantity,unitAmountCents:item.unitPrice.amountCents}));const merchandise=items.reduce((sum,item)=>checkedAdd(sum,checkedMultiply(item.unitAmountCents,item.quantity)),0);if(merchandise!==draft.pricing.subtotal.amountCents||checkedAdd(merchandise,draft.pricing.shipping.amount.amountCents)!==draft.pricing.total.amountCents)throw new StripePaymentError("PRICING_UNAVAILABLE","Stripe sandbox pricing is inconsistent.",503);return deepFreeze({correlationId,currency:"usd" as const,customerEmail:draft.customer.email,shippingAddress:{...draft.shippingAddress},items,subtotalCents:merchandise,discountCents:0,shippingCents:draft.pricing.shipping.amount.amountCents,taxCents:0,totalCents:draft.pricing.total.amountCents});}

