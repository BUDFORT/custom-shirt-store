import type { AdminCatalogQuery, CatalogFamily, CatalogStatus } from "./types.ts";
const statuses = new Set<CatalogStatus>(["DRAFT","ACTIVE","ARCHIVED"]);
const families = new Set<CatalogFamily>(["APPAREL","PRINTED_PACKAGING","BANNER","STICKER","DTF_TRANSFER"]);
const text = (value:string|undefined,max:number) => { const result=value?.trim(); if (!result) return undefined; if (result.length>max) throw new Error(`Search must be ${max} characters or fewer.`); return result; };
export function parseAdminCatalogQuery(params: URLSearchParams): AdminCatalogQuery {
  const page=Math.max(1,Math.min(1000,Number(params.get("page")||"1")||1)); const rawSize=Number(params.get("pageSize")||"25"); const pageSize=Math.max(1,Math.min(100,Number.isInteger(rawSize)?rawSize:25));
  const status=params.get("status") as CatalogStatus|null, family=params.get("family") as CatalogFamily|null, rawCustom=params.get("customizable");
  if(status&&!statuses.has(status)) throw new Error("Unsupported catalog status."); if(family&&!families.has(family)) throw new Error("Unsupported product family.");
  return { q:text(params.get("q")??undefined,100), category:text(params.get("category")??undefined,100), status:status??undefined, family:family??undefined, customizable:rawCustom===null?undefined:rawCustom==="true"?true:rawCustom==="false"?false:undefined, page, pageSize };
}
