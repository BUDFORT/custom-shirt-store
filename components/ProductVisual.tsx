import type { Product } from "@/lib/products";

export type ProductView = "front" | "back" | "detail";
const viewLabels: Record<ProductView, string> = { front: "front view", back: "back view", detail: "fabric and print detail" };

export function ProductVisual({ product, className = "", view = "front", decorative = false }: { product: Product; className?: string; view?: ProductView; decorative?: boolean }) {
  const accessibility = decorative ? { "aria-hidden": true as const } : { role: "img", "aria-label": `${product.name}, ${viewLabels[view]}: stylized ${product.category.toLowerCase()} shirt` };
  return <div className={`product-visual product-view-${view} ${className}`} data-view={view} style={{ "--art-bg": product.accent } as React.CSSProperties} {...accessibility}><span aria-hidden="true" className="visual-index">TF—{product.slug.slice(-2).toUpperCase()}</span><div aria-hidden="true" className="tee-shape"><span>{view === "back" ? "THREAD / FORM" : view === "detail" ? product.art : product.art}</span></div><span aria-hidden="true" className="visual-caption">{viewLabels[view].toUpperCase()}</span></div>;
}
