import Link from "next/link";
import type { CatalogProductDetail } from "@/lib/catalog/types";

export function ProductInformation({ product }: { product: CatalogProductDetail }) {
  return <section className="product-information" aria-labelledby="product-information-heading"><div className="product-information-header"><p className="eyebrow">Product information</p><h2 id="product-information-heading">Before you choose</h2></div><div className="information-grid"><section><h3>Fit & design</h3><p>{product.fit}</p><ul>{product.details.map((detail) => <li key={detail}>{detail}</li>)}</ul><small>Sample catalog descriptions; final specifications must be verified before launch.</small></section><section><h3>Materials & care</h3><p>Fiber composition, garment origin, production details, and care instructions have not been verified for this sample catalog.</p><p>Review confirmed product labeling before purchase once final inventory is available.</p></section><section><h3>Delivery & returns</h3><p>Estimated dispatch and return conditions are available in the draft policy.</p><Link href="/shipping-returns">Shipping and returns →</Link></section></div></section>;
}
