import { notFound } from "next/navigation";
import Link from "next/link";
import { products, getProduct, formatPrice } from "@/lib/products";
import { ProductVisual } from "@/components/ProductVisual";
import { ProductOptions } from "@/components/ProductOptions";
import { ProductCard } from "@/components/ProductCard";

export function generateStaticParams() { return products.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; const product = getProduct(slug); return { title: product?.name ?? "Product" }; }
export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const product = getProduct(slug); if (!product) notFound();
  const related = products.filter((item) => item.slug !== slug).slice(0, 3);
  return <div className="shell page-wrap"><div className="breadcrumbs"><Link href="/products">Shop</Link><span>/</span><span>{product.name}</span></div><section className="product-detail"><ProductVisual product={product} className="detail-visual" /><div className="product-info"><p className="eyebrow">{product.category} / Drop 01</p><h1>{product.name}</h1><p className="detail-price">{formatPrice(product.price)}</p><p className="detail-description">{product.description}</p><ProductOptions product={product} /><div className="details-list"><h2>Details</h2>{product.details.map((detail) => <p key={detail}><span>+</span>{detail}</p>)}</div></div></section><section className="section related"><div className="section-heading"><div><p className="eyebrow">Keep looking</p><h2>Also in rotation</h2></div></div><div className="product-grid">{related.map((item, index) => <ProductCard key={item.slug} product={item} index={index} />)}</div></section></div>;
}
