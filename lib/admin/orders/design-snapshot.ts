import type { AdminDesignDto, AdminDesignLayerDto } from "./types.ts";

const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==="object"&&!Array.isArray(value);
const finite=(...values:unknown[])=>values.every(Number.isFinite);
const percent=(value:unknown)=>Number(value)/100;
const title=(value:string)=>value.replace(/\b\w/g,(letter)=>letter.toUpperCase());
const surfaceName=(printAreaKey:string)=>printAreaKey.toLowerCase().includes("back")?"Back":"Front";
const textAlign=(value:unknown):"left"|"center"|"right"=>value==="left"||value==="right"?value:"center";
type Bounds={x:number;y:number;width:number;height:number};
const bounds=(value:unknown):Bounds|null=>object(value)&&finite(value.x,value.y,value.width,value.height)?{x:Number(value.x),y:Number(value.y),width:Number(value.width),height:Number(value.height)}:null;
function layer(value:unknown, printAreaBounds:Bounds={x:0,y:0,width:100,height:100}):AdminDesignLayerDto|null{
  if(object(value)&&value.visible===false)return null;
  if(!object(value)||!finite(value.xBps,value.yBps,value.widthBps,value.heightBps))return null;
  const box={x:printAreaBounds.x+percent(value.xBps)*printAreaBounds.width/100,y:printAreaBounds.y+percent(value.yBps)*printAreaBounds.height/100,width:percent(value.widthBps)*printAreaBounds.width/100,height:percent(value.heightBps)*printAreaBounds.height/100,rotation:Number.isFinite(value.rotationBps)?percent(value.rotationBps):0};
  if((value.type==="text"||!("assetId" in value))&&typeof value.text==="string")return{type:"text",text:value.text,color:typeof value.color==="string"?value.color:"#111111",textAlign:textAlign(value.textAlign),fontSize:Number.isFinite(value.fontSize)?Number(value.fontSize):16,...box};
  return typeof value.assetId==="string"?{type:"artwork",assetId:value.assetId,...box}:null;
}
function layers(values:unknown, printAreaBounds?:Bounds):AdminDesignLayerDto[]{return Array.isArray(values)?values.flatMap((item)=>layer(item,printAreaBounds)??[]):[];}
export function adminDesignSnapshot(value:unknown, printAreaBoundsByKey:Readonly<Record<string,unknown>>={}):AdminDesignDto|null{
  if(!object(value)||typeof value.designId!=="string"||!Number.isInteger(value.version)||!object(value.configuration)||!Array.isArray(value.assets))return null;
  const configuration=value.configuration;
  let views:AdminDesignDto["views"]=[];
  if(configuration.schemaVersion===1&&object(configuration.views)){
    const viewsRecord=configuration.views as Record<string,unknown>;
    views=(["front","back"] as const).flatMap((name)=>{
      const candidate=viewsRecord[name];
      if(!object(candidate)||!object(candidate.printArea)||typeof candidate.printArea.id!=="string"||!Array.isArray(candidate.layers))return[];
      return[{name:title(name),printAreaLabel:candidate.printArea.id,layers:layers(candidate.layers)}];
    });
  }else if(configuration.schemaVersion===2&&Array.isArray(configuration.surfaces)){
    views=configuration.surfaces.flatMap((surface)=>{
      if(!object(surface)||typeof surface.printAreaKey!=="string"||!Array.isArray(surface.layers))return[];
      return[{name:surfaceName(surface.printAreaKey),printAreaLabel:surface.printAreaKey,layers:layers(surface.layers,bounds(printAreaBoundsByKey[surface.printAreaKey])??undefined)}];
    });
  }
  if(!views.length)return null;
  const assets=value.assets.flatMap((asset)=>object(asset)&&typeof asset.id==="string"&&typeof asset.fileName==="string"&&typeof asset.contentType==="string"?[{id:asset.id,fileName:asset.fileName,contentType:asset.contentType}]:[]);
  return{id:value.designId,version:Number(value.version),views,assets};
}
