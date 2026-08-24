"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArtworkUpload } from "./ArtworkUpload";
import { CustomizerCartAction } from "./CustomizerCartAction";
import { ProductMockupCanvas } from "./ProductMockupCanvas";
import { LayerSummary } from "./LayerSummary";
import { useCustomizer } from "@/hooks/customizer/useCustomizer";
import { commitHistory, createEditorHistory, redoHistory, transformsEqual, undoHistory } from "@/lib/customizer/history";
import { alignLayer, duplicateLayer, removeLayer, reorderLayer, updateLayer } from "@/lib/customizer/state";
import { resolveCustomizerSurface, resolveCustomizerSurfaces } from "@/lib/customizer/surfaces";
import { shortcutForKey } from "@/lib/customizer/shortcuts";
import { APPROVED_FONTS, type DesignState, type EditorTemplate, type LayerTransform } from "@/lib/customizer/types";
import type { CatalogImage } from "@/lib/catalog/types";

type Product = { id: string; slug: string; name: string; art: string; accent: string; category: { name: string }; frontImage: CatalogImage | null; backImage: CatalogImage | null };
type TransformTransaction = Readonly<{ id: string; state: DesignState; transform: LayerTransform }>;

const historyLimit = 40;

export function CustomizerWorkspace({ product, variant, color, size, template, localDraftId, savedDesignId }: {
  product: Product;
  variant: { id: string; color: string; size: string };
  color: string;
  size: string;
  template: EditorTemplate;
  localDraftId?: string;
  savedDesignId?: string;
}) {
  const context = useMemo(() => ({
    productId: product.id,
    variantId: variant.id,
    productHandle: product.slug,
    selectedColor: color,
    selectedSize: size,
    templateId: template.id,
    templateVersion: template.version,
    productFamily: template.productFamily,
    printAreaKeys: template.printAreas.map((item) => item.printAreaKey),
  }), [color, product.id, product.slug, size, template, variant.id]);
  const customizer = useCustomizer(context, localDraftId, savedDesignId);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [selected, setSelected] = useState<string>();
  const [history, setHistory] = useState(() => createEditorHistory<DesignState>());
  const transformTransaction = useRef<TransformTransaction | null>(null);

  const area = template.printAreas.find((item) => item.printAreaKey === customizer.state.view) ?? template.printAreas[0];
  const surfaces = useMemo(() => resolveCustomizerSurfaces(template), [template]);
  const currentSurface = useMemo(() => resolveCustomizerSurface(template, area?.surfaceKey ?? "front"), [area?.surfaceKey, template]);
  const layers = customizer.state.placements[area?.printAreaKey ?? ""]?.layers ?? [];
  const active = layers.find((layer) => layer.id === selected);

  const commit = useCallback((next: DesignState, previous = customizer.state) => {
    const changed = JSON.stringify(next) !== JSON.stringify(previous);
    setHistory((current) => commitHistory(current, previous, next, changed, historyLimit));
    if (changed) customizer.setState(next);
  }, [customizer]);

  const undo = useCallback(() => {
    setHistory((current) => {
      const result = undoHistory(current, customizer.state);
      if (result) customizer.setState(result.state);
      return result?.history ?? current;
    });
  }, [customizer]);

  const redo = useCallback(() => {
    setHistory((current) => {
      const result = redoHistory(current, customizer.state);
      if (result) customizer.setState(result.state);
      return result?.history ?? current;
    });
  }, [customizer]);

  const updateSelected = useCallback((patch: Parameters<typeof updateLayer>[3]) => {
    if (selected) commit(updateLayer(customizer.state, customizer.state.view, selected, patch));
  }, [commit, customizer.state, selected]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (["INPUT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable));
      const action = shortcutForKey(event, typing);
      if (!action) return;
      if (action === "undo") { event.preventDefault(); undo(); return; }
      if (action === "redo") { event.preventDefault(); redo(); return; }
      const activeLayer = customizer.state.placements[customizer.state.view]?.layers.find((layer) => layer.id === selected);
      if (!activeLayer || activeLayer.locked) return;
      if (action === "delete") { event.preventDefault(); commit(removeLayer(customizer.state, customizer.state.view, activeLayer.id)); setSelected(undefined); return; }
      if (action === "duplicate") { event.preventDefault(); commit(duplicateLayer(customizer.state, customizer.state.view, activeLayer.id, crypto.randomUUID())); return; }
      const distances: Record<string, readonly [number, number]> = {
        "nudge-left": [event.shiftKey ? -5 : -1, 0],
        "nudge-right": [event.shiftKey ? 5 : 1, 0],
        "nudge-up": [0, event.shiftKey ? -5 : -1],
        "nudge-down": [0, event.shiftKey ? 5 : 1],
      };
      const distance = distances[action];
      if (!distance) return;
      event.preventDefault();
      commit(updateLayer(customizer.state, customizer.state.view, activeLayer.id, {
        transform: { ...activeLayer.transform, x: activeLayer.transform.x + distance[0], y: activeLayer.transform.y + distance[1] },
      }));
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [commit, customizer.state, redo, selected, undo]);

  const startTransform = useCallback((id: string) => {
    const layer = customizer.state.placements[customizer.state.view]?.layers.find((item) => item.id === id);
    if (!layer || layer.locked) return;
    transformTransaction.current = { id, state: customizer.state, transform: layer.transform };
  }, [customizer.state]);

  const finishTransform = useCallback((id: string, transform: LayerTransform) => {
    const transaction = transformTransaction.current;
    transformTransaction.current = null;
    if (!transaction || transaction.id !== id || transformsEqual(transaction.transform, transform)) return;
    const original = transaction.state.placements[transaction.state.view]?.layers.find((item) => item.id === id);
    if (!original || original.locked) return;
    commit(updateLayer(transaction.state, transaction.state.view, id, { transform }), transaction.state);
  }, [commit]);

  const clearTransform = useCallback(() => { transformTransaction.current = null; }, []);

  const layerAction = (id: string, action: "forward" | "backward" | "front" | "back" | "duplicate" | "delete" | "toggleVisibility" | "toggleLock") => {
    if (action === "delete") { commit(removeLayer(customizer.state, customizer.state.view, id)); setSelected(undefined); return; }
    if (action === "duplicate") { commit(duplicateLayer(customizer.state, customizer.state.view, id, crypto.randomUUID())); return; }
    if (action === "toggleVisibility" || action === "toggleLock") {
      const layer = layers.find((item) => item.id === id);
      if (layer) commit(updateLayer(customizer.state, customizer.state.view, id, action === "toggleVisibility" ? { visible: !layer.visible } : { locked: !layer.locked }));
      return;
    }
    commit(reorderLayer(customizer.state, customizer.state.view, id, action));
  };

  return <div className="customizer-app" aria-busy={!customizer.hydrated}>
    <header className="customizer-app-header"><div><p className="eyebrow">Custom design</p><h1>Make it<br /><em>your own.</em></h1></div><div className="customizer-product-meta"><h2>{product.name}</h2><dl><div><dt>Color</dt><dd>{color}</dd></div><div><dt>Size</dt><dd>{size}</dd></div></dl></div></header>
    <div className="customizer-view-toggle" role="group" aria-label="Editor mode"><button type="button" aria-pressed={mode === "edit"} onClick={() => setMode("edit")}>Edit</button><button type="button" aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>Preview</button></div>
    <div className="customize-workspace">
      <aside className="customize-tools" aria-label="Design controls">{mode === "edit" && <>
        <ArtworkUpload onUpload={customizer.upload} message={customizer.message} onMessage={customizer.setMessage} />
        <button className="button button-light" type="button" onClick={() => setSelected(customizer.addText())}>Add text</button>
        <section className="customizer-panel"><p className="customizer-step">02</p><div><h2>Side</h2><div className="customizer-view-toggle" role="group" aria-label="Side">{surfaces.map((surface) => <button key={surface.key} type="button" aria-pressed={currentSurface.key === surface.key} onClick={() => { if (surface.printArea) customizer.setView(surface.printArea.printAreaKey); setSelected(undefined); }}>{surface.label}</button>)}</div><p>{area ? `${area.physicalWidthMm} × ${area.physicalHeightMm} mm` : ""}</p></div></section>
        <div className="customizer-toolbar customizer-history-toolbar" aria-label="History controls">
          <button type="button" onClick={undo} disabled={!history.past.length}>Undo</button><button type="button" onClick={redo} disabled={!history.future.length}>Redo</button>
        </div>
        <details className="customizer-arrange" aria-label="Arrange selected layer"><summary>Arrange</summary><div className="customizer-toolbar customizer-layer-toolbar" aria-label="Layer controls">
          {(["left", "centerX", "right", "top", "centerY", "bottom", "center"] as const).map((alignment) => <button key={alignment} type="button" disabled={!active || active.locked} onClick={() => active && commit(alignLayer(customizer.state, customizer.state.view, active.id, alignment))}>{alignment === "centerX" ? "Center X" : alignment === "centerY" ? "Center Y" : alignment[0].toUpperCase() + alignment.slice(1)}</button>)}
          {(["back", "backward", "forward", "front"] as const).map((direction) => <button key={direction} type="button" disabled={!active} onClick={() => active && layerAction(active.id, direction)}>{({ back: "To back", backward: "Backward", forward: "Forward", front: "To front" })[direction]}</button>)}
        </div></details>
        {active && <section className="customizer-panel"><p className="customizer-step">03</p><div><h2>Selected layer</h2><label>Name<input value={active.name} maxLength={80} onChange={(event) => updateSelected({ name: event.target.value.slice(0, 80) })} /></label><label><input type="checkbox" checked={active.visible} onChange={(event) => updateSelected({ visible: event.target.checked })} /> Visible</label><label><input type="checkbox" checked={active.locked} onChange={(event) => updateSelected({ locked: event.target.checked })} /> Lock</label><label>Rotation<input type="number" min="0" max="359" value={active.transform.rotationDeg} onChange={(event) => commit(updateLayer(customizer.state, customizer.state.view, active.id, { transform: { ...active.transform, rotationDeg: Number(event.target.value) || 0 } }))} /></label>{active.type === "text" && <><label>Text<textarea value={active.text} maxLength={240} onChange={(event) => updateSelected({ text: event.target.value.slice(0, 240) })} /></label><label>Font<select value={active.fontId} onChange={(event) => updateSelected({ fontId: event.target.value as typeof active.fontId })}>{APPROVED_FONTS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}</select></label><label>Size<input type="number" min="8" max="96" value={active.fontSize} onChange={(event) => updateSelected({ fontSize: Math.max(8, Math.min(96, Number(event.target.value) || 8)) })} /></label><label>Color<input type="color" value={active.color} onChange={(event) => updateSelected({ color: event.target.value })} /></label><label>Align<select value={active.textAlign} onChange={(event) => updateSelected({ textAlign: event.target.value as typeof active.textAlign })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label></>}</div></section>}
        {active && <div className="selected-layer-actions"><button type="button" onClick={() => layerAction(active.id, "duplicate")}>Duplicate</button><button type="button" className="button-danger" onClick={() => layerAction(active.id, "delete")}>Delete</button></div>}
        <LayerSummary view={currentSurface.label} layers={layers} selectedId={selected} onSelect={setSelected} onAction={layerAction} />
      </>}</aside>
      <ProductMockupCanvas productHandle={product.slug} color={color} size={size} template={template} view={area?.printAreaKey ?? ""} surface={currentSurface} layers={layers} assetUrls={customizer.assetUrls} mode={mode} selectedId={selected} onSelect={setSelected} onTransformStart={startTransform} onTransformCancel={clearTransform} onTransform={finishTransform} />
    </div>
    <footer className="customize-footer-action"><Link className="button button-light" href={`/products/${product.slug}`}>Return to product</Link><div><CustomizerCartAction product={{ id: product.id, slug: product.slug }} variant={variant} state={customizer.state} onAssetBound={customizer.setServerAsset} /><p>Selected: {color} / {size}</p></div></footer>
  </div>;
}
