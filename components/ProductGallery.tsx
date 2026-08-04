"use client";
import { KeyboardEvent, useRef, useState } from "react";
import type { Product } from "@/lib/products";
import { ProductVisual, type ProductView } from "./ProductVisual";

const views: { id: ProductView; label: string }[] = [
  { id: "front", label: "Front view" }, { id: "back", label: "Back view" }, { id: "detail", label: "Fabric and print detail" },
];

export function ProductGallery({ product }: { product: Product }) {
  const [selected, setSelected] = useState<ProductView>("front");
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % views.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + views.length) % views.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = views.length - 1;
    else return;
    event.preventDefault(); setSelected(views[next].id); buttons.current[next]?.focus();
  };
  return <section className="product-gallery" aria-label={`${product.name} image gallery`}>
    <div className="gallery-main" aria-live="polite"><ProductVisual product={product} view={selected} className="detail-visual" /></div>
    <div className="gallery-thumbnails" role="group" aria-label="Choose product image">{views.map((view, index) => <button key={view.id} ref={(node) => { buttons.current[index] = node; }} type="button" aria-label={`Show ${view.label.toLowerCase()}`} aria-pressed={selected === view.id} onClick={() => setSelected(view.id)} onKeyDown={(event) => onKeyDown(event, index)}><ProductVisual product={product} view={view.id} decorative /><span>{view.label}</span></button>)}</div>
  </section>;
}
