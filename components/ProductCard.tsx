import Link from "next/link";
import type { CatalogProductCard } from "@/lib/catalog/types";
import { formatCatalogPrice } from "@/lib/catalog/types";
import { ProductVisual } from "./ProductVisual";
export function ProductCard({ product, index }: { product: CatalogProductCard; index: number }) { return <article className="product-card"><Link href={`/products/${product.slug}`}><ProductVisual product={product} image={product.image} /><div className="product-meta"><div><span className="product-number">0{index + 1}</span><h3>{product.name}</h3><p>{product.category.name}</p><span className={`card-stock stock-${product.stockStatus.toLowerCase()}`}>{product.stockStatus === "OUT_OF_STOCK" ? "Out of stock" : product.stockStatus === "LOW_STOCK" ? "Limited availability" : "Available"}</span></div><strong>{product.priceVaries && "From "}{formatCatalogPrice(product.priceCents)}</strong></div></Link></article>; }
