import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomizerWorkspace } from "@/components/customizer/CustomizerWorkspace";
import { getProductBySlug,listProductSlugs } from "@/lib/catalog";
import { isLocalCustomizerDraftId } from "@/lib/customizer/storage";
import { getCustomizationTemplateForVariant } from "@/lib/customization-templates/repository";

export const revalidate=15;
export async function generateStaticParams(){return(await listProductSlugs()).map((handle)=>({handle}));}
export async function generateMetadata({params}:{params:Promise<{handle:string}>}){const{handle}=await params;const product=await getProductBySlug(handle);return{title:product?`Customize ${product.name}`:"Customizer"};}

export default async function CustomizePage({params,searchParams}:{params:Promise<{handle:string}>;searchParams:Promise<{color?:string;size?:string;draft?:string;savedDesignId?:string}>}){
  const{handle}=await params,query=await searchParams,product=await getProductBySlug(handle),localDraftId=isLocalCustomizerDraftId(query.draft)?query.draft:undefined,savedDesignId=typeof query.savedDesignId==="string"&&query.savedDesignId?query.savedDesignId:undefined;
  if(!product)notFound();
  const color=product.colors.some((item)=>item.name===query.color)?query.color!:product.colors.find((item)=>item.available)?.name??product.colors[0]?.name??"Unavailable";
  const variants=product.variants.filter((item)=>item.color===color&&item.purchasable),size=variants.some((item)=>item.size===query.size)?query.size!:(variants.find((item)=>item.size==="M")??variants[0])?.size??product.sizes[0]?.name??"Unavailable",variant=product.variants.find((item)=>item.color===color&&item.size===size);
  if(!variant||!variant.purchasable||!product.customizationEligible)notFound();
  const template=await getCustomizationTemplateForVariant(variant.id);if(!template||!template.printAreas.length)notFound();const images=[...variant.images,...product.images],frontImage=images.find((image)=>image.role==="FRONT")??images.find((image)=>image.role==="GALLERY")??images[0]??null,backImage=images.find((image)=>image.role==="BACK")??frontImage,clientProduct={id:product.id,slug:product.slug,name:product.name,art:product.art,accent:product.accent,category:product.category,frontImage,backImage};
  return <div className="shell page-wrap customize-page"><nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/products">Shop</Link><span aria-hidden="true">/</span><Link href={`/products/${product.slug}`}>{product.name}</Link><span aria-hidden="true">/</span><span>Customize</span></nav><div className="customizer-status" role="note"><strong>Artwork preview</strong><span>Upload, position, and save artwork securely before adding a customized item to your cart.</span></div><CustomizerWorkspace key={`${savedDesignId??localDraftId??"new"}:${variant.id}:${template.id}:${template.version}`} product={clientProduct} variant={{id:variant.id,color:variant.color,size:variant.size}} color={color} size={size} template={template} localDraftId={localDraftId} savedDesignId={savedDesignId}/></div>;
}
