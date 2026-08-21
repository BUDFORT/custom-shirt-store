"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addArtworkLayer, addTextLayer, bindServerAsset, createDesignState, selectDesignView, transformArtworkLayer } from "@/lib/customizer/state";
import { createLocalCustomizerDraftId, isLocalCustomizerDraftId, loadArtworkAsset, loadStoredDraft, saveArtworkAsset, saveStoredDraft, shouldApplyDraftOperation, type LocalCustomizerDraftContext, type LocalCustomizerDraftId } from "@/lib/customizer/storage";
import type { ArtworkLayer, DesignState, DesignView, LayerTransform } from "@/lib/customizer/types";
import { validateArtworkFile } from "@/lib/customizer/validation";

function imageRatio(file: File) {
  return new Promise<number>((resolve, reject) => {
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image.naturalWidth / image.naturalHeight); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Artwork could not be read.")); };
    image.src = url;
  });
}

function blank(context: LocalCustomizerDraftContext) { return createDesignState(context.productHandle, context.selectedColor, context.selectedSize,{id:context.templateId,version:context.templateVersion,productFamily:context.productFamily as DesignState["productFamily"],printAreas:context.printAreaKeys.map((printAreaKey)=>({printAreaKey}))}); }

export function useCustomizer(context: LocalCustomizerDraftContext, requestedLocalDraftId?: string) {
  const [activeDraftId, setActiveDraftId] = useState<LocalCustomizerDraftId>(() => isLocalCustomizerDraftId(requestedLocalDraftId) ? requestedLocalDraftId : createLocalCustomizerDraftId());
  const [state, setState] = useState<DesignState>(() => blank(context));
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [message, setMessage] = useState("");
  const urls = useRef(new Set<string>());
  const generation = useRef(0);
  const contextKey = useMemo(() => JSON.stringify(context), [context]);

  const revokeArtworkUrls = useCallback(() => {
    for (const url of urls.current) URL.revokeObjectURL(url);
    urls.current.clear();
  }, []);
  const replaceDraftInUrl = useCallback((draftId: LocalCustomizerDraftId) => {
    const url = new URL(window.location.href);
    url.searchParams.set("draft", draftId);
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    if (!isLocalCustomizerDraftId(requestedLocalDraftId)) replaceDraftInUrl(activeDraftId);
  }, [activeDraftId, requestedLocalDraftId, replaceDraftInUrl]);

  useEffect(() => {
    const currentGeneration = ++generation.current;
    let active = true;
    revokeArtworkUrls();
    void (async () => {
      const restored = await loadStoredDraft(activeDraftId, context);
      if (!active || generation.current !== currentGeneration) return;
      if (restored.kind === "context-mismatch") {
        const replacement = createLocalCustomizerDraftId();
        setActiveDraftId(replacement);
        replaceDraftInUrl(replacement);
        return;
      }
      const next = restored.kind === "found" ? restored.state : blank(context);
      if (!active || generation.current !== currentGeneration) return;
      setAssetUrls({});
      setHydrated(false);
      setMessage("");
      setState(next);
      for (const layer of Object.values(next.placements).flatMap((placement)=>placement.layers).filter((layer):layer is ArtworkLayer=>layer.type==="artwork")) {
        try {
          const blob = await loadArtworkAsset(layer.assetId);
          if (!blob || !active || generation.current !== currentGeneration) continue;
          const url = URL.createObjectURL(blob);
          if (!active || generation.current !== currentGeneration) { URL.revokeObjectURL(url); continue; }
          urls.current.add(url);
          setAssetUrls((current) => ({ ...current, [layer.assetId]: url }));
        } catch {
          if (active && generation.current === currentGeneration) setMessage("Some saved artwork could not be restored. Upload it again to continue.");
        }
      }
      if (active && generation.current === currentGeneration) setHydrated(true);
    })();
    return () => { active = false; };
  }, [activeDraftId, contextKey, context, replaceDraftInUrl, revokeArtworkUrls]);

  useEffect(() => {
    if (!hydrated) return;
    const draftForWrite = activeDraftId, contextForWrite = context, stateForWrite = state;
    void (async () => {
      const saved = await saveStoredDraft(draftForWrite, contextForWrite, stateForWrite);
      if (!saved && shouldApplyDraftOperation(activeDraftId, draftForWrite)) setMessage("Your layout could not be saved in this browser.");
    })();
  }, [activeDraftId, contextKey, context, hydrated, state]);

  useEffect(() => () => revokeArtworkUrls(), [revokeArtworkUrls]);

  const upload = useCallback(async (file: File) => {
    const validation = validateArtworkFile(file);
    if (!validation.ok) { setMessage(validation.message); return false; }
    const targetView = state.view, uploadGeneration = generation.current;
    try {
      const ratio = await imageRatio(file), assetId = crypto.randomUUID();
      await saveArtworkAsset(assetId, file);
      if (generation.current !== uploadGeneration) return false;
      const url = URL.createObjectURL(file); urls.current.add(url);
      setAssetUrls((current) => ({ ...current, [assetId]: url }));
      const max = 58, width = ratio >= 1 ? max : max * ratio, height = ratio >= 1 ? max / ratio : max;
      const layer: ArtworkLayer = { id: crypto.randomUUID(), type: "artwork", assetId, name: file.name, mimeType: file.type, aspectRatio: ratio, visible:true, locked:false, transform:{x: (100 - width) / 2, y: (100 - height) / 2, width, height,rotationDeg:0} };
      setState((current) => addArtworkLayer(current, layer, targetView));
      setMessage(`${file.name} added to the ${targetView} view.`);
      return true;
    } catch { setMessage("Artwork could not be loaded. Try another file."); return false; }
  }, [state.view]);

  const setView = useCallback((view: DesignView) => setState((current) => selectDesignView(current, view)), []);
  const transform = useCallback((view: DesignView, id: string, value: LayerTransform) => setState((current) => transformArtworkLayer(current, view, id, value)), []);
  const setServerAsset = useCallback((assetId: string, serverAssetId: string) => setState((current) => bindServerAsset(current, assetId, serverAssetId)), []);
  const addText=useCallback(()=>{const id=crypto.randomUUID();setState(current=>addTextLayer(current,{id,type:"text",name:"Text",text:"Your text",fontId:"inter",fontSize:18,color:"#111111",textAlign:"center",visible:true,locked:false,transform:{x:25,y:40,width:50,height:18,rotationDeg:0}}));return id;},[]);
  return { state, setState, assetUrls, hydrated, message, setMessage, upload, addText, setView, transform, setServerAsset, localDraftId: activeDraftId };
}
