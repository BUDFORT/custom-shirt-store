"use client";
import { useMemo } from "react";
import Link from "next/link";
import { ArtworkUpload } from "./ArtworkUpload";
import { CustomizerCartAction } from "./CustomizerCartAction";
import { LayerSummary } from "./LayerSummary";
import { PreviewCanvas } from "./PreviewCanvas";
import { useCustomizer } from "@/hooks/customizer/useCustomizer";
import type { CatalogImage } from "@/lib/catalog/types";

type Product={id:string;slug:string;name:string;art:string;accent:string;category:{name:string};frontImage:CatalogImage|null;backImage:CatalogImage|null};

export function CustomizerWorkspace({product,variant,color,size,localDraftId}:{product:Product;variant:{id:string;color:string;size:string};color:string;size:string;localDraftId?:string}){
  const context=useMemo(()=>({productId:product.id,variantId:variant.id,productHandle:product.slug,selectedColor:color,selectedSize:size}),[color,product.id,product.slug,size,variant.id]);
  const customizer=useCustomizer(context,localDraftId),layers=customizer.state.placements[customizer.state.view].layers,image=customizer.state.view==="front"?product.frontImage:product.backImage;
  return <div className="customizer-app" aria-busy={!customizer.hydrated}><header className="customizer-app-header"><div><p className="eyebrow">Artwork preview / Milestone 01</p><h1>Make it<br/><em>your own.</em></h1></div><div className="customizer-product-meta"><h2>{product.name}</h2><dl><div><dt>Color</dt><dd>{color}</dd></div><div><dt>Size</dt><dd>{size}</dd></div></dl></div></header><div className="customize-workspace"><div className="customize-tools"><ArtworkUpload onUpload={customizer.upload} message={customizer.message} onMessage={customizer.setMessage}/><section className="customizer-panel" aria-labelledby="view-heading"><p className="customizer-step">02</p><div><h2 id="view-heading">Print location</h2><div className="customizer-view-toggle" role="group" aria-label="Garment view"><button type="button" aria-pressed={customizer.state.view==="front"} onClick={()=>customizer.setView("front")}>Front</button><button type="button" aria-pressed={customizer.state.view==="back"} onClick={()=>customizer.setView("back")}>Back</button></div><p>Each view keeps its own artwork placement.</p></div></section><LayerSummary view={customizer.state.view} layers={layers}/></div><PreviewCanvas product={product} image={image} view={customizer.state.view} layers={layers} assetUrls={customizer.assetUrls} onTransform={customizer.transform}/></div><footer className="customize-footer-action"><Link className="button button-light" href={`/products/${product.slug}`}>← Return to product</Link><div><CustomizerCartAction product={{id:product.id,slug:product.slug}} variant={variant} state={customizer.state} onAssetBound={customizer.setServerAsset}/><p>Selected: {color} / {size}</p></div></footer></div>;
}
