import { AdminAuthError } from "../auth/errors.ts";
import type { AdminOrderQuery,FulfillmentStatus,PaymentStatus } from "./types.ts";

const payment=new Set<PaymentStatus>(["PENDING","PAID","CONFIRMED","PROCESSING","FULFILLED","CANCELLED","REFUNDED"]);
const fulfillment=new Set<FulfillmentStatus>(["UNFULFILLED","IN_PRODUCTION","READY_TO_SHIP","SHIPPED","COMPLETED","CANCELLED"]);
const allowed=new Set(["q","paymentStatus","fulfillmentStatus","from","to","after","pageSize"]);
const datePattern=/^\d{4}-\d{2}-\d{2}$/;const orderPattern=/^[A-Z0-9][A-Z0-9-]{2,63}$/i;
function date(value:string,name:string){if(!datePattern.test(value))throw new AdminAuthError("INVALID_FILTER",`${name} must use YYYY-MM-DD.`,400);const parsed=new Date(`${value}T00:00:00.000Z`);if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)throw new AdminAuthError("INVALID_FILTER",`${name} is invalid.`,400);return parsed;}
export function parseAdminOrderQuery(input:URLSearchParams):AdminOrderQuery{
  for(const key of input.keys())if(!allowed.has(key))throw new AdminAuthError("INVALID_FILTER","An unsupported order filter was provided.",400);
  const rawQ=input.get("q")?.trim().replace(/\s+/g," ");if(rawQ&&rawQ.length>100)throw new AdminAuthError("INVALID_FILTER","Search must be 100 characters or fewer.",400);
  if(rawQ&&rawQ.length<3&&!orderPattern.test(rawQ))throw new AdminAuthError("INVALID_FILTER","Search must contain at least 3 characters.",400);
  const rawPayment=input.get("paymentStatus")||undefined;if(rawPayment&&!payment.has(rawPayment as PaymentStatus))throw new AdminAuthError("INVALID_FILTER","Payment status is invalid.",400);
  const rawFulfillment=input.get("fulfillmentStatus")||undefined;if(rawFulfillment&&!fulfillment.has(rawFulfillment as FulfillmentStatus))throw new AdminAuthError("INVALID_FILTER","Fulfillment status is invalid.",400);
  const fromValue=input.get("from"),toValue=input.get("to");const from=fromValue?date(fromValue,"From date"):undefined;const toStart=toValue?date(toValue,"To date"):undefined;const toExclusive=toStart?new Date(toStart.getTime()+86400000):undefined;
  if(from&&toExclusive&&(toExclusive.getTime()<=from.getTime()||toExclusive.getTime()-from.getTime()>366*86400000))throw new AdminAuthError("INVALID_FILTER","Date range must be valid and no longer than one year.",400);
  const after=input.get("after")||undefined;if(after&&!orderPattern.test(after))throw new AdminAuthError("INVALID_FILTER","Pagination cursor is invalid.",400);
  const rawSize=input.get("pageSize");const parsedSize=rawSize?Number(rawSize):25;if(!Number.isInteger(parsedSize)||parsedSize<1||parsedSize>100)throw new AdminAuthError("INVALID_FILTER","Page size must be from 1 through 100.",400);
  return Object.freeze({...(rawQ?{q:rawQ}:{}),...(rawPayment?{paymentStatus:rawPayment as PaymentStatus}:{}),...(rawFulfillment?{fulfillmentStatus:rawFulfillment as FulfillmentStatus}:{}),...(from?{from}:{}),...(toExclusive?{toExclusive}:{}),...(after?{after}:{}),pageSize:parsedSize});
}
export const isStripeSessionSearch=(value:string)=>/^cs_(?:test|live)_[A-Za-z0-9_]{8,}$/.test(value);
export const isOrderNumberSearch=(value:string)=>/^TF-[A-Z0-9-]{3,}$/i.test(value);
