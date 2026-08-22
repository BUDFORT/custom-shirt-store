export type ProductionMethodDto = Readonly<{ id:string; code:string; name:string; description:string|null; active:boolean }>;
export type ProductProductionMethodDto = Readonly<{ id:string; code:string; name:string; isDefault:boolean }>;
export const CONTROLLED_PRODUCTION_METHOD_CODES = ["DTG","DTF","SCREEN_PRINT","EMBROIDERY","SUBLIMATION","PRINTED_PACKAGING","STICKER_LABEL","TRANSFER","OUTSOURCED"] as const;
export type ControlledProductionMethodCode = typeof CONTROLLED_PRODUCTION_METHOD_CODES[number];
