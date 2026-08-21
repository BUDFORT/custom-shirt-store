/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/refs */
"use client";

import { useEffect, useRef, useState } from "react";
import { fabricToNormalized, normalizedToFabric } from "@/lib/customizer/fabric-adapter";
import type { DesignView, EditorLayer, LayerTransform } from "@/lib/customizer/types";

type Props = {
  view: DesignView;
  layers: readonly EditorLayer[];
  assetUrls: Record<string, string>;
  mode: "edit" | "preview";
  selectedId?: string;
  onTransformStart: (id: string) => void;
  onTransform: (id: string, value: LayerTransform) => void;
  onTransformCancel: () => void;
  onSelect: (id: string) => void;
};

type FabricObject = any;

export function FabricPrintArea({
  view,
  layers,
  assetUrls,
  mode,
  selectedId,
  onTransformStart,
  onTransform,
  onTransformCancel,
  onSelect,
}: Props) {
  const [ready, setReady] = useState(0);
  const element = useRef<HTMLCanvasElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<any>(null);
  const fabricRef = useRef<any>(null);
  const objects = useRef(new Map<string, FabricObject>());
  const syncing = useRef(false);
  const callbacks = useRef({ onTransformStart, onTransform, onTransformCancel, onSelect });
  callbacks.current = { onTransformStart, onTransform, onTransformCancel, onSelect };

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    const objectMap = objects.current;

    void (async () => {
      const fabric = await import("fabric");
      if (cancelled || !element.current) return;

      fabricRef.current = fabric;
      const width = Math.max(1, container.current?.clientWidth ?? 1);
      const height = Math.max(1, container.current?.clientHeight ?? 1);
      const next = new fabric.Canvas(element.current, {
        width,
        height,
        preserveObjectStacking: true,
        selection: true,
      });
      canvas.current = next;
      const resize = () => { const w = Math.max(1, container.current?.clientWidth ?? 1), h = Math.max(1, container.current?.clientHeight ?? 1); next.setDimensions({ width: w, height: h }); setReady((value) => value + 1); };
      observer = new ResizeObserver(resize);
      if (container.current) observer.observe(container.current);

      const select = (event: any) => {
        const target = event.selected?.[0];
        if (target?.layerId) callbacks.current.onSelect(target.layerId);
      };
      next.on("selection:created", select);
      next.on("selection:updated", select);
      next.on("mouse:down", (event: any) => {
        if (!syncing.current && event.target?.layerId && event.target.selectable) {
          callbacks.current.onTransformStart(event.target.layerId);
        }
      });
      next.on("mouse:up", (event: any) => {
        const target = event.target;
        if (!syncing.current && target?.layerId) {
          callbacks.current.onTransform(target.layerId, fabricToNormalized(target, width, height));
        } else {
          callbacks.current.onTransformCancel();
        }
      });
      next.on("object:modified", (event: any) => {
        if (!syncing.current && event.target?.layerId) {
          callbacks.current.onTransform(event.target.layerId, fabricToNormalized(event.target, width, height));
        }
      });
      setReady((value) => value + 1);
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      canvas.current?.dispose();
      canvas.current = undefined;
      objectMap.clear();
    };
  }, [view]);

  useEffect(() => {
    const target = canvas.current;
    const fabric = fabricRef.current;
    if (!target || !fabric) return;

    const width = target.getWidth();
    const height = target.getHeight();
    const wanted = new Set(layers.filter((layer) => layer.visible).map((layer) => layer.id));
    syncing.current = true;

    for (const [id, object] of objects.current) {
      if (!wanted.has(id)) {
        target.remove(object);
        objects.current.delete(id);
      }
    }

    void Promise.all(
      layers.filter((layer) => layer.visible).map(async (layer) => {
        let object = objects.current.get(layer.id);
        const position = normalizedToFabric(layer.transform, width, height);
        if (!object) {
          if (layer.type === "text") {
            object = new fabric.Textbox(layer.text, { fontSize: layer.fontSize, fill: layer.color, textAlign: layer.textAlign });
          } else {
            const url = assetUrls[layer.assetId];
            if (!url) return;
            object = layer.mimeType === "image/svg+xml"
              ? fabric.util.groupSVGElements((await fabric.loadSVGFromURL(url)).objects)
              : await fabric.FabricImage.fromURL(url);
          }
          object.layerId = layer.id;
          objects.current.set(layer.id, object);
          target.add(object);
        }

        if (layer.type === "text") {
          object.set({ text: layer.text, fontSize: layer.fontSize, fill: layer.color, textAlign: layer.textAlign });
        }
        const { width: targetWidth, height: targetHeight, ...transform } = position;
        object.set({
          ...transform,
          originX: "left",
          originY: "top",
          scaleX: targetWidth / Math.max(1, object.width ?? 1),
          scaleY: targetHeight / Math.max(1, object.height ?? 1),
          visible: true,
          selectable: mode === "edit" && !layer.locked,
          evented: mode === "edit" && !layer.locked,
          hasControls: mode === "edit" && !layer.locked,
          lockMovementX: layer.locked,
          lockMovementY: layer.locked,
          lockScalingX: layer.locked,
          lockScalingY: layer.locked,
          lockRotation: layer.locked,
          lockSkewingX: true,
          lockSkewingY: true,
          lockUniScaling: true,
          uniformScaling: true,
          minScaleLimit: 0.08,
          cornerSize: 18,
          transparentCorners: false,
          padding: 6,
          controlsVisibility: { ml: false, mr: false, mt: false, mb: false, mtr: true },
        });
      }),
    ).then(() => {
      layers.filter((layer) => layer.visible).forEach((layer) => {
        const object = objects.current.get(layer.id);
        if (object) target.bringObjectToFront(object);
      });
      target.selection = mode === "edit";
      if (mode === "preview") target.discardActiveObject();
      target.requestRenderAll();
      syncing.current = false;
    });
  }, [layers, assetUrls, mode, ready]);

  useEffect(() => {
    const target = canvas.current;
    const object = selectedId ? objects.current.get(selectedId) : undefined;
    if (!target || mode !== "edit") return;
    if (object && object.selectable) target.setActiveObject(object);
    else target.discardActiveObject();
    target.requestRenderAll();
  }, [selectedId, mode, layers, ready]);

  return <div ref={container} className="fabric-print-area" data-testid="fabric-print-area"><canvas ref={element} data-testid="fabric-canvas" aria-label="Template print-area editor" /></div>;
}
