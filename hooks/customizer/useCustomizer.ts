"use client";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { addArtworkLayer,createDesignState,selectDesignView,transformArtworkLayer } from "@/lib/customizer/state";
import { designStorageKey,loadArtworkAsset,loadStoredDesign,saveArtworkAsset,saveStoredDesign } from "@/lib/customizer/storage";
import type { ArtworkLayer,DesignState,DesignView,LayerTransform } from "@/lib/customizer/types";
import { validateArtworkFile } from "@/lib/customizer/validation";

function imageRatio(file:File){return new Promise<number>((resolve,reject)=>{const url=URL.createObjectURL(file);const image=new Image();image.onload=()=>{URL.revokeObjectURL(url);resolve(image.naturalWidth/image.naturalHeight);};image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Artwork could not be read."));};image.src=url;});}

export function useCustomizer(productHandle:string,selectedColor:string,selectedSize:string){
  const[state,setState]=useState<DesignState>(()=>createDesignState(productHandle,selectedColor,selectedSize));
  const[assetUrls,setAssetUrls]=useState<Record<string,string>>({});
  const[hydrated,setHydrated]=useState(false);const[message,setMessage]=useState("");
  const urls=useRef(new Set<string>());const key=useMemo(()=>designStorageKey(productHandle,selectedColor,selectedSize),[productHandle,selectedColor,selectedSize]);
  useEffect(()=>{let active=true;queueMicrotask(()=>{if(!active)return;const expected={productHandle,selectedColor,selectedSize};const restored=loadStoredDesign(key,expected)??createDesignState(productHandle,selectedColor,selectedSize);setState(restored);void Promise.all([...restored.placements.front.layers,...restored.placements.back.layers].map(async(layer)=>{try{const blob=await loadArtworkAsset(layer.assetId);if(blob&&active){const url=URL.createObjectURL(blob);urls.current.add(url);setAssetUrls((current)=>({...current,[layer.assetId]:url}));}}catch{if(active)setMessage("Some saved artwork could not be restored. Upload it again to continue.");}})).finally(()=>{if(active)setHydrated(true);});});return()=>{active=false;};},[key,productHandle,selectedColor,selectedSize]);
  useEffect(()=>{if(hydrated&&!saveStoredDesign(key,state))queueMicrotask(()=>setMessage("Your layout could not be saved in this browser."));},[hydrated,key,state]);
  useEffect(()=>()=>{for(const url of urls.current)URL.revokeObjectURL(url);},[]);
  const upload=useCallback(async(file:File)=>{const validation=validateArtworkFile(file);if(!validation.ok){setMessage(validation.message);return false;}const targetView=state.view;try{const ratio=await imageRatio(file);const assetId=crypto.randomUUID();await saveArtworkAsset(assetId,file);const url=URL.createObjectURL(file);urls.current.add(url);setAssetUrls((current)=>({...current,[assetId]:url}));const max=58;const width=ratio>=1?max:max*ratio;const height=ratio>=1?max/ratio:max;const layer:ArtworkLayer={id:crypto.randomUUID(),type:"artwork",assetId,name:file.name,mimeType:file.type,aspectRatio:ratio,x:(100-width)/2,y:(100-height)/2,width,height};setState((current)=>addArtworkLayer(current,layer,targetView));setMessage(`${file.name} added to the ${targetView} view.`);return true;}catch{setMessage("Artwork could not be loaded. Try another file.");return false;}},[state.view]);
  const setView=useCallback((view:DesignView)=>setState((current)=>selectDesignView(current,view)),[]);
  const transform=useCallback((view:DesignView,id:string,value:LayerTransform)=>setState((current)=>transformArtworkLayer(current,view,id,value)),[]);
  return{state,assetUrls,hydrated,message,setMessage,upload,setView,transform};
}
