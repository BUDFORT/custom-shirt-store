import type { FulfillmentStatus } from "./types.ts";
export const actionableStatuses=["IN_PRODUCTION","READY_TO_SHIP","SHIPPED","COMPLETED"] as const;
const next:Partial<Record<FulfillmentStatus,FulfillmentStatus>>={UNFULFILLED:"IN_PRODUCTION",IN_PRODUCTION:"READY_TO_SHIP",READY_TO_SHIP:"SHIPPED",SHIPPED:"COMPLETED"};
export function nextFulfillmentStatus(current:FulfillmentStatus){return next[current]??null;}
export function isValidTransition(from:FulfillmentStatus,to:FulfillmentStatus){return next[from]===to;}
export const fulfillmentLabel=(status:FulfillmentStatus)=>status.toLowerCase().replaceAll("_"," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());
