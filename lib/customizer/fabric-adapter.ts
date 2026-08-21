import type { EditorLayer, LayerTransform } from "./types.ts";

export type FabricEditorMetadata=Readonly<{layerId:string;layerType:EditorLayer["type"]}>;
export const normalizedToFabric=(transform:LayerTransform,width:number,height:number)=>({left:transform.x/100*width,top:transform.y/100*height,width:transform.width/100*width,height:transform.height/100*height,angle:transform.rotationDeg});
export const fabricToNormalized=(value:{left?:number;top?:number;width?:number;height?:number;scaleX?:number;scaleY?:number;angle?:number},canvasWidth:number,canvasHeight:number):LayerTransform=>{const width=Math.max(8,Math.min(100,((value.width??0)*(value.scaleX??1))/canvasWidth*100)),height=Math.max(8,Math.min(100,((value.height??0)*(value.scaleY??1))/canvasHeight*100));return{x:Math.max(0,Math.min(100-width,(value.left??0)/canvasWidth*100)),y:Math.max(0,Math.min(100-height,(value.top??0)/canvasHeight*100)),width,height,rotationDeg:((value.angle??0)%360+360)%360};};
