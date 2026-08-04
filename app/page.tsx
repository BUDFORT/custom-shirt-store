import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { products } from "@/lib/products";

export default function Home() {
  return (
    <>
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">Independent essentials · Drop 01</p>
          <h1>Built for the<br /><em>everyday.</em></h1>
          <p className="hero-dek">Premium-weight tees, precise fits, and no noise. Designed for the rhythm of the city.</p>
          <div className="hero-actions">
            <Link className="button button-dark" href="/products">Shop the collection <span>↗</span></Link>
            <Link className="text-link" href="/about">Our approach →</Link>
          </div>
        </div>
        <div className="hero-art" aria-label="Abstract placeholder for the heavyweight black T-shirt campaign">
          <span className="hero-number">01</span>
          <div className="shirt-mark">T/F</div>
          <p>HEAVYWEIGHT<br />UNIFORM</p>
        </div>
      </section>

      <section className="ticker" aria-label="Product qualities">
        <div>240 GSM COTTON <span>✦</span> RELAXED SILHOUETTES <span>✦</span> SMALL-BATCH PRODUCTION <span>✦</span> MADE TO BE WORN</div>
      </section>

      <section className="section shell">
        <div className="section-heading">
          <div><p className="eyebrow">The essentials</p><h2>Current rotation</h2></div>
          <Link className="text-link" href="/products">View all pieces →</Link>
        </div>
        <div className="product-grid">
          {products.slice(0, 3).map((product, index) => <ProductCard key={product.slug} product={product} index={index} />)}
        </div>
      </section>

      <section className="manifesto">
        <div className="shell manifesto-grid">
          <p className="eyebrow">The uniform, reconsidered</p>
          <div><h2>Less, but <em>better.</em></h2><p>We obsess over the things that matter: hand feel, drape, and durability. Every piece earns its place in your rotation.</p><Link className="button button-light" href="/about">Read our story</Link></div>
        </div>
      </section>
    </>
  );
}
