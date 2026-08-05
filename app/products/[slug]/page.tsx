import { notFound } from "next/navigation";
import Link from "next/link";
import { products, formatPrice } from "@/lib/products";
import { getProductBySlug, getProducts } from "@/lib/product-repository";
import { ProductGallery } from "@/components/ProductGallery";
import { ProductOptions } from "@/components/ProductOptions";
import { ProductCard } from "@/components/ProductCard";
import { ProductReassurance } from "@/components/ProductReassurance";
import { ProductInformation } from "@/components/ProductInformation";

export function generateStaticParams() { return products.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; const product = await getProductBySlug(slug); return { title: product?.name ?? "Product" }; }
export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const product = await getProductBySlug(slug); if (!product) notFound();
  const related = (await getProducts()).filter((item) => item.slug !== slug).slice(0, 3);
  return <div className="shell page-wrap"><div className="breadcrumbs"><Link href="/products">Shop</Link><span>/</span><span>{product.name}</span></div><section className="product-detail"><ProductGallery product={product} /><div className="product-info"><p className="eyebrow">{product.category} / Drop 01</p><h1>{product.name}</h1><p className="detail-price">{formatPrice(product.price)}</p><p className="detail-description">{product.description}</p><ProductOptions product={product} /><ProductReassurance /></div></section><ProductInformation product={product} /><section className="section related" aria-labelledby="related-heading"><div className="section-heading"><div><p className="eyebrow">Keep looking</p><h2 id="related-heading">Also in rotation</h2></div></div><div className="product-grid related-products">{related.map((item, index) => <ProductCard key={item.slug} product={item} index={index} />)}</div></section></div>;
}
