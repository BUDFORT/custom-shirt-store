import Link from "next/link";
import type { Product } from "@/lib/products";
import { formatPrice } from "@/lib/products";
import { ProductVisual } from "./ProductVisual";
export function ProductCard({ product, index }: { product: Product; index: number }) { return <article className="product-card"><Link href={`/products/${product.slug}`}><ProductVisual product={product} /><div className="product-meta"><div><span className="product-number">0{index + 1}</span><h3>{product.name}</h3><p>{product.category}</p></div><strong>{formatPrice(product.price)}</strong></div></Link></article> }
