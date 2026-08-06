import type { ArtworkLayer, DesignState, DesignView, LayerTransform } from "./types.ts";

const clamp = (value:number,min:number,max:number) => Math.min(max,Math.max(min,value));
export function createDesignState(productHandle:string,selectedColor:string,selectedSize:string):DesignState {
  return {version:1,productHandle,selectedColor,selectedSize,view:"front",placements:{front:{layers:[]},back:{layers:[]}}};
}
export function selectDesignView(state:DesignState,view:DesignView):DesignState { return {...state,view}; }
export function addArtworkLayer(state:DesignState,layer:ArtworkLayer,view:DesignView=state.view):DesignState {
  return {...state,placements:{...state.placements,[view]:{layers:[...state.placements[view].layers,layer]}}};
}
export function transformArtworkLayer(state:DesignState,view:DesignView,id:string,next:LayerTransform):DesignState {
  const width=clamp(next.width,8,100);const height=clamp(next.height,8,100);
  const transform={x:clamp(next.x,0,100-width),y:clamp(next.y,0,100-height),width,height};
  return {...state,placements:{...state.placements,[view]:{layers:state.placements[view].layers.map((layer)=>layer.id===id?{...layer,...transform}:layer)}}};
}
export function bindServerAsset(state:DesignState,assetId:string,serverAssetId:string):DesignState{return{...state,placements:{front:{layers:state.placements.front.layers.map((layer)=>layer.assetId===assetId?{...layer,serverAssetId}:layer)},back:{layers:state.placements.back.layers.map((layer)=>layer.assetId===assetId?{...layer,serverAssetId}:layer)}}};}
function validLayer(value:unknown):value is ArtworkLayer {
  if(!value||typeof value!=="object")return false;const layer=value as Record<string,unknown>;
  return layer.type==="artwork"&&["id","assetId","name","mimeType"].every((key)=>typeof layer[key]==="string")&&(layer.serverAssetId===undefined||typeof layer.serverAssetId==="string")&&["aspectRatio","x","y","width","height"].every((key)=>typeof layer[key]==="number"&&Number.isFinite(layer[key]));
}
export function restoreDesignState(value:string|null,expected:{productHandle:string;selectedColor:string;selectedSize:string}):DesignState|null {
  if(!value)return null;try{const parsed=JSON.parse(value) as Record<string,unknown>;if(parsed.version!==1||parsed.productHandle!==expected.productHandle||parsed.selectedColor!==expected.selectedColor||parsed.selectedSize!==expected.selectedSize||!(["front","back"] as unknown[]).includes(parsed.view))return null;const placements=parsed.placements as Record<string,{layers?:unknown[]}>|undefined;if(!placements||!Array.isArray(placements.front?.layers)||!Array.isArray(placements.back?.layers)||!placements.front.layers.every(validLayer)||!placements.back.layers.every(validLayer))return null;let state=createDesignState(expected.productHandle,expected.selectedColor,expected.selectedSize);state={...state,view:parsed.view as DesignView,placements:{front:{layers:placements.front.layers},back:{layers:placements.back.layers}}};for(const view of ["front","back"] as const)for(const layer of state.placements[view].layers)state=transformArtworkLayer(state,view,layer.id,layer);return state;}catch{return null;}
}
