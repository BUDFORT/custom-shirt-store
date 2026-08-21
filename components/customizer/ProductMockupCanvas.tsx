/* eslint-disable @next/next/no-img-element -- the production-style source asset must remain an uncropped contained mockup. */
"use client";

import { FabricPrintArea } from "./FabricPrintArea";
import { heavyweightCoreTeeMediumCalibration, mockupKind, mockupPlacement } from "@/lib/customizer/mockup";
import type { EditorLayer, EditorTemplate, LayerTransform } from "@/lib/customizer/types";

export function ProductMockupCanvas(props: { productHandle: string; color: string; size: string; template: EditorTemplate; view: string; layers: readonly EditorLayer[]; assetUrls: Record<string, string>; mode: "edit" | "preview"; selectedId?: string; onTransformStart: (id: string) => void; onTransform: (id: string, value: LayerTransform) => void; onTransformCancel: () => void; onSelect: (id: string) => void }) {
  const area = props.template.printAreas.find((item) => item.printAreaKey === props.view) ?? props.template.printAreas[0];
  const placement = mockupPlacement(props.template, area, props.productHandle);
  const kind = mockupKind(props.template);
  const aspect = area ? area.physicalWidthMm / area.physicalHeightMm : 1;
  return <section className={`product-mockup-panel mockup-kind-${kind}`} aria-label="Product mockup preview" data-testid="product-mockup"><header><div><p className="eyebrow">Live product preview</p><p className="mockup-context">{kind === "bag" ? "Mylar packaging development surface" : "White Marle development mockup"} · {props.color} / {props.size}</p></div><p>{area?.displayName ?? "Print area"}</p></header><div className="product-mockup" style={{ aspectRatio: kind === "bag" ? String(aspect) : "1" }}>
    {kind === "shirt" && (props.productHandle === "heavyweight-core-tee" ? <img className="product-mockup-image" src={heavyweightCoreTeeMediumCalibration.frontAsset} alt="Heavyweight Core Tee development mockup" /> : <svg className="product-mockup-shirt" viewBox="0 0 100 120" aria-hidden="true"><path d="M29 15 40 8h20l11 7 18 13-10 17-10-5v70H31V40l-10 5-10-17 18-13Z" /></svg>)}
    {kind === "bag" && <div className="product-mockup-bag" aria-hidden="true"><span>MYLAR BAG<br />{area?.physicalWidthMm} × {area?.physicalHeightMm} mm</span></div>}
    {kind === "banner" && <div className="product-mockup-banner" aria-hidden="true" />}
    {kind === "transfer" && <div className="product-mockup-transfer" aria-hidden="true" />}
    <div className={`mockup-print-area ${props.mode === "preview" ? "mockup-print-area-preview" : ""}`} style={{ left: `${placement.x * 100}%`, top: `${placement.y * 100}%`, width: `${placement.width * 100}%`, height: `${placement.height * 100}%` }}>
      <FabricPrintArea {...props} />
    </div></div>
  </section>;
}
