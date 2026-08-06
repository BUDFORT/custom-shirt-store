export const DESIGN_SCHEMA_VERSION=1;export const PRINT_SCHEMA_VERSION=1;export const MAX_DESIGN_LAYERS=10;export const MAX_ARTWORK_BYTES=10*1024*1024;
export type DesignView="front"|"back";
export type DesignLayerInput={assetId:string;x:number;y:number;width:number;height:number};
export type SaveDesignInput={productId:string;variantId:string;views:Record<DesignView,{layers:DesignLayerInput[]}>};
export type CanonicalDesignLayer={type:"artwork";assetId:string;xBps:number;yBps:number;widthBps:number;heightBps:number};
export type CanonicalDesignConfiguration={schemaVersion:1;printSchemaVersion:1;views:Record<DesignView,{printArea:{id:string;widthUnits:number;heightUnits:number};layers:CanonicalDesignLayer[]}>};
export type ValidatedDesign={id:string;productId:string;productVariantId:string;version:number;status:"READY"|"LOCKED";configuration:CanonicalDesignConfiguration;designHash:string;assets:Array<{id:string;fileName:string;contentType:string;sha256:string}>};
export type DesignSummaryDto={id:string;version:number;views:DesignView[]};
