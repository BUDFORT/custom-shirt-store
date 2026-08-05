import type { CheckoutAddressDto,CheckoutCartItemDto,CheckoutCustomerDto,DiscountSummaryDto,MoneyDto,ShippingSummaryDto,TaxSummaryDto } from "../types.ts";
export interface DiscountProvider{calculateDiscounts(input:{customer:CheckoutCustomerDto;items:CheckoutCartItemDto[];codes:string[];subtotal:MoneyDto}):Promise<DiscountSummaryDto>;}
export interface ShippingProvider{quoteShipping(input:{customer:CheckoutCustomerDto;shippingAddress:CheckoutAddressDto;items:CheckoutCartItemDto[];requestedServiceId?:string;merchandiseSubtotal:MoneyDto;discountTotal:MoneyDto}):Promise<ShippingSummaryDto>;}
export interface TaxProvider{calculateTax(input:{customer:CheckoutCustomerDto;shippingAddress:CheckoutAddressDto;billingAddress:CheckoutAddressDto;items:CheckoutCartItemDto[];subtotal:MoneyDto;discountTotal:MoneyDto;shipping:ShippingSummaryDto}):Promise<TaxSummaryDto>;}
export type PricingProviders={discountProvider:DiscountProvider;shippingProvider:ShippingProvider;taxProvider:TaxProvider};
export type DevelopmentProviderRegistry={mode:"development";kind:"development";paymentReady:false;providers:PricingProviders};
export type ProductionProviderRegistry={mode:"production";kind:"production";paymentReady:true;providers:PricingProviders};
export type CheckoutProviderRegistry=DevelopmentProviderRegistry|ProductionProviderRegistry;
