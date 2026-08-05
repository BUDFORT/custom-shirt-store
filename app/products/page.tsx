import type { Metadata } from "next";
import { ProductCard } from "@/components/ProductCard";
import { getProducts } from "@/lib/product-repository";
export const metadata: Metadata = { title: "Shop" };
export default async function ProductsPage() { const products = await getProducts(); return <div className="shell page-wrap"><header className="page-header"><p className="eyebrow">Drop 01 / All pieces</p><h1>The collection</h1><p>Purposeful silhouettes. Substantial fabrics. Six pieces built to work harder in your wardrobe.</p></header><div className="filter-row"><span>ALL PRODUCTS</span><span>{products.length} PIECES</span></div><div className="product-grid all-products">{products.map((product, index) => <ProductCard product={product} index={index} key={product.slug} />)}</div></div> }
