export type DesignView = "front" | "back";
export type ArtworkLayer = Readonly<{
  id: string;
  type: "artwork";
  assetId: string;
  serverAssetId?: string;
  name: string;
  mimeType: string;
  aspectRatio: number;
  x: number;
  y: number;
  width: number;
  height: number;
}>;
export type DesignState = Readonly<{
  version: 1;
  productHandle: string;
  selectedColor: string;
  selectedSize: string;
  view: DesignView;
  placements: Readonly<Record<DesignView, Readonly<{ layers: readonly ArtworkLayer[] }>>>;
}>;
export type LayerTransform = Pick<ArtworkLayer, "x" | "y" | "width" | "height">;

