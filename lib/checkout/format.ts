import type { CheckoutAddressDto, MoneyDto } from "./types.ts";
export function formatCheckoutMoney(value:MoneyDto|{amountCents:number}){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value.amountCents/100);}
export function formatCheckoutDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"Unavailable":new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short"}).format(date);}
export function formatCheckoutAddress(value:CheckoutAddressDto){return[value.recipient,value.line1,value.line2,[value.city,value.region,value.postalCode].filter(Boolean).join(", "),value.countryCode].filter(Boolean);}
