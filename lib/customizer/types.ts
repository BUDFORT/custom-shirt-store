export type DesignView=string;
export type ArtworkLayer=Readonly<{id:string;type:"artwork";assetId:string;serverAssetId?:string;name:string;mimeType:string;aspectRatio:number;x:number;y:number;width:number;height:number}>;
export type PrintArea=Readonly<{printAreaKey:string;displayName:string;surfaceKey:string;physicalWidthMm:number;physicalHeightMm:number;normalizedBounds:unknown;safeZone:unknown|null;bleedZone:unknown|null}>;
export type EditorTemplate=Readonly<{id:string;templateKey:string;version:number;productFamily:"APPAREL"|"PRINTED_PACKAGING"|"BANNER"|"STICKER"|"DTF_TRANSFER";displayName:string;physicalWidthMm:number;physicalHeightMm:number;printAreas:readonly PrintArea[]}>;
export type DesignState=Readonly<{version:2;productHandle:string;selectedColor:string;selectedSize:string;templateId:string;templateVersion:number;productFamily:EditorTemplate["productFamily"];view:string;placements:Readonly<Record<string,Readonly<{layers:readonly ArtworkLayer[]}>>>}>;
export type LayerTransform=Pick<ArtworkLayer,"x"|"y"|"width"|"height">;
