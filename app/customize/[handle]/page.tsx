import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomizerWorkspace } from "@/components/customizer/CustomizerWorkspace";
import { getProductBySlug,listProductSlugs } from "@/lib/catalog";

export const revalidate=15;
export async function generateStaticParams(){return(await listProductSlugs()).map((handle)=>({handle}));}
export async function generateMetadata({params}:{params:Promise<{handle:string}>}){const{handle}=await params;const product=await getProductBySlug(handle);return{title:product?`Customize ${product.name}`:"Customizer"};}

export default async function CustomizePage({params,searchParams}:{params:Promise<{handle:string}>;searchParams:Promise<{color?:string;size?:string}>}){
  const{handle}=await params;const query=await searchParams;const product=await getProductBySlug(handle);if(!product)notFound();
  const color=product.colors.some((item)=>item.name===query.color)?query.color!:product.colors.find((item)=>item.available)?.name??product.colors[0]?.name??"Unavailable";
  const variants=product.variants.filter((item)=>item.color===color&&item.purchasable);const size=variants.some((item)=>item.size===query.size)?query.size!:(variants.find((item)=>item.size==="M")??variants[0])?.size??product.sizes[0]?.name??"Unavailable";
  const variant=product.variants.find((item)=>item.color===color&&item.size===size);const images=[...(variant?.images??[]),...product.images];
  const frontImage=images.find((image)=>image.role==="FRONT")??images.find((image)=>image.role==="GALLERY")??images[0]??null;
  const backImage=images.find((image)=>image.role==="BACK")??frontImage;
  const clientProduct={slug:product.slug,name:product.name,art:product.art,accent:product.accent,category:product.category,frontImage,backImage};
  return <div className="shell page-wrap customize-page"><nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/products">Shop</Link><span aria-hidden="true">/</span><Link href={`/products/${product.slug}`}>{product.name}</Link><span aria-hidden="true">/</span><span>Customize</span></nav><div className="customizer-status" role="note"><strong>Artwork preview</strong><span>Upload and position artwork locally. Text tools, pricing, saved accounts, and custom checkout are not included yet.</span></div><CustomizerWorkspace product={clientProduct} color={color} size={size}/></div>;
}
