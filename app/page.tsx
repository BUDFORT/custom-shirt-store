import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { getProducts } from "@/lib/product-repository";

export default async function Home() {
  const products = await getProducts();
  return (
    <>
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">Premium blanks · Original graphics · Made personal</p>
          <h1>Built for the<br /><em>everyday.</em></h1>
          <p className="hero-dek">Premium blanks and original streetwear, ready to wear or make your own.</p>
          <div className="hero-actions">
            <Link className="button button-dark" href="/products">Shop the collection <span>↗</span></Link>
            <Link className="text-link" href={`/customize/${products[0].slug}?color=${encodeURIComponent(products[0].colors[0].name)}&size=${products[0].sizes[2]}`}>Preview customization →</Link>
          </div>
        </div>
        <div className="hero-art" aria-label="Abstract placeholder for the heavyweight black T-shirt campaign">
          <span className="hero-number">01</span>
          <div className="shirt-mark">T/F</div>
          <p>HEAVYWEIGHT<br />UNIFORM</p>
        </div>
      </section>

      <section className="ticker" aria-label="Product qualities">
        <div>READY TO WEAR <span>✦</span> ORIGINAL GRAPHICS <span>✦</span> CUSTOMIZER PREVIEW <span>✦</span> SAMPLE COLLECTION</div>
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
          <div><h2>Less, but <em>better.</em></h2><p>We focus on proportion, visual restraint, and original ideas. Final garment specifications will be confirmed before launch.</p><Link className="button button-light" href="/about">Read our story</Link></div>
        </div>
      </section>
    </>
  );
}
