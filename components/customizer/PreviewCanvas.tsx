"use client";

import Image from "next/image";
import { useRef } from "react";

import type { ArtworkLayer, DesignView, LayerTransform } from "@/lib/customizer/types";

type PreviewCanvasProps = {
  product: { name: string; accent: string };
  image: unknown;
  view: DesignView;
  label: string;
  layers: readonly ArtworkLayer[];
  assetUrls: Record<string, string>;
  mode: "edit" | "preview";
  aspectRatio: number;
  transparent?: boolean;
  onTransform: (view: DesignView, layerId: string, transform: LayerTransform) => void;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function PreviewCanvas({ product, view, label, layers, assetUrls, mode, aspectRatio, transparent = false, onTransform }: PreviewCanvasProps) {
  const boundary = useRef<HTMLDivElement>(null);
  function moveLayer(layer: ArtworkLayer, clientX: number, clientY: number) {
    if (mode !== "edit") return;
    const rect = boundary.current?.getBoundingClientRect();
    if (!rect) return;
    onTransform(view, layer.id, {
      x: clamp(((clientX - rect.left) / rect.width) * 100 - layer.width / 2, 0, 100 - layer.width),
      y: clamp(((clientY - rect.top) / rect.height) * 100 - layer.height / 2, 0, 100 - layer.height),
      width: layer.width,
      height: layer.height,
    });
  }
  return <section className={`customizer-preview ${transparent ? "customizer-preview-clean" : ""}`} aria-label={`${label} preview`}>
    <div className="customizer-preview-stage" style={{ "--print-aspect": String(aspectRatio) } as React.CSSProperties}>
      {!transparent ? <div className="product-visual" style={{ background: product.accent }} aria-label={`${product.name} preview`} /> : null}
      <div ref={boundary} className="customizer-print-boundary" aria-label={`Printable ${label} area`}>
        {layers.map((layer) => {
          const previewUrl = assetUrls[layer.assetId];
          if (!previewUrl) return null;
          return <button key={layer.id} className="customizer-artwork-move" type="button" disabled={mode !== "edit"} aria-label={`Move ${layer.name} in ${label}`} style={{ left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, height: `${layer.height}%` }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); moveLayer(layer, event.clientX, event.clientY); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) moveLayer(layer, event.clientX, event.clientY); }} onKeyDown={(event) => { const delta = event.shiftKey ? 5 : 2; const changes: Record<string, [number, number]> = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] }; const change = changes[event.key]; if (change) { event.preventDefault(); onTransform(view, layer.id, { x: clamp(layer.x + change[0], 0, 100 - layer.width), y: clamp(layer.y + change[1], 0, 100 - layer.height), width: layer.width, height: layer.height }); } }}><Image src={previewUrl} alt={layer.name} fill unoptimized /></button>;
        })}
        {layers.length === 0 ? <p className="customizer-preview-empty">Upload artwork to place it inside this print boundary.</p> : null}
      </div>
    </div>
    <p className="customizer-preview-caption">{transparent ? "Transparent DTF transfer workspace" : "Garment preview"} · {label}</p>
  </section>;
}
