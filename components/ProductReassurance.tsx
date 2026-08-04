import Link from "next/link";
import { storeInfo } from "@/lib/store-info";

export function ProductReassurance() {
  return <aside className="product-reassurance" aria-labelledby="reassurance-heading"><h2 id="reassurance-heading">Good to know</h2><ul><li><strong>Shipping</strong><span>{storeInfo.shipping.announcement}</span></li><li><strong>Dispatch</strong><span>{storeInfo.shipping.dispatchEstimate} This is an estimate, not a guarantee.</span></li><li><strong>Returns</strong><span>{storeInfo.returns.standard}</span></li></ul><Link href="/shipping-returns">Read the draft shipping and returns policy →</Link></aside>;
}
