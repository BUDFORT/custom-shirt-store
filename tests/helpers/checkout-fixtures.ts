import type { CheckoutCartItemDto,CheckoutCustomerDto,PrepareCheckoutRequest } from "../../lib/checkout/types.ts";import { usd } from "../../lib/checkout/pricing/money.ts";
export const customer:CheckoutCustomerDto={email:"buyer@example.com",firstName:"Ada",lastName:"Buyer"};
export const address={recipient:"Ada Buyer",line1:"123 Test Street",city:"Brooklyn",region:"NY",postalCode:"11201",countryCode:"US"};
export const request=(overrides:Partial<PrepareCheckoutRequest>={}):PrepareCheckoutRequest=>({customer,shippingAddress:address,billingAddress:{sameAsShipping:true},cart:{items:[{variantId:"v1",quantity:2,previousUnitPriceCents:4800}]},discountCodes:[],...overrides});
export const validatedItem=(amount=4800,quantity=2):CheckoutCartItemDto=>({productId:"p1",productSlug:"core",productName:"Core Tee",variantId:"v1",sku:"CORE-INK-M",color:"Ink",size:"M",shippingClass:"APPAREL",taxClass:"APPAREL",quantity,unitPrice:usd(amount),lineSubtotal:usd(amount*quantity)});
