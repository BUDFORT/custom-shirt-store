import "server-only";
import { AssetStatus, DesignStatus, ProductStatus, VariantStatus } from "../generated/prisma/enums.ts";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { DesignError } from "./errors.ts";
import { canonicalDesign, canonicalDesignV2 } from "./canonical.ts";
import { assetIdsFromConfiguration, compareAssetMembership } from "./asset-membership.ts";
import { hashDesign } from "./validation.ts";
import type { CustomizationTemplateDefinition, SaveDesignInput, SaveDesignV2Input } from "./types.ts";
import { permittedPrintAreaKeys } from "../catalog-domain/foundation.ts";

const json = (value: unknown) => value as Prisma.InputJsonValue;

export async function saveDesignTransaction(database: PrismaClient, input: SaveDesignInput, ownerKeyHash: string) {
  const configuration = canonicalDesign(input.views);
  const { assetIds } = assetIdsFromConfiguration(configuration);
  return database.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({
      where: { id: input.variantId },
      select: { id: true, status: true, product: { select: { id: true, status: true, customizationEligible: true } } },
    });
    const assets = await tx.uploadedAsset.findMany({
      where: { id: { in: assetIds }, ownerKeyHash, status: AssetStatus.READY },
      select: { id: true, sha256: true },
    });
    if (!variant || variant.product.id !== input.productId || variant.status !== VariantStatus.ACTIVE || variant.product.status !== ProductStatus.ACTIVE || !variant.product.customizationEligible) {
      throw new DesignError("DESIGN_UNAVAILABLE", "This product variant cannot be customized.", 409);
    }
    if (assets.length !== assetIds.length || assets.some((asset) => !asset.sha256)) {
      throw new DesignError("ASSET_UNAVAILABLE", "Upload and verify every artwork file before saving.", 409);
    }
    const hashes = Object.fromEntries(assets.map((asset) => [asset.id, asset.sha256!]));
    const designHash = hashDesign(input.productId, input.variantId, configuration, hashes);
    const existing = await tx.design.findFirst({
      where: { ownerKeyHash, designHash, status: { in: [DesignStatus.READY, DesignStatus.LOCKED] } },
      select: { id: true, version: true, configuration: true, assetMemberships: { select: { assetId: true } } },
    });
    if (existing) {
      const membership = compareAssetMembership(existing.configuration, existing.assetMemberships.map((item) => item.assetId));
      if (!membership.consistent || JSON.stringify(existing.configuration) !== JSON.stringify(configuration)) {
        throw new DesignError("DESIGN_UNAVAILABLE", "The saved design failed an integrity check.", 409);
      }
      return { designId: existing.id, version: existing.version };
    }
    const created = await tx.design.create({
      data: { productId: input.productId, productVariantId: input.variantId, status: DesignStatus.READY, configuration: json(configuration), version: 1, ownerKeyHash, designHash, printSchemaVersion: 1 },
      select: { id: true, version: true },
    });
    await tx.designAsset.createMany({ data: assetIds.map((assetId) => ({ designId: created.id, assetId })), skipDuplicates: true });
    const memberships = await tx.designAsset.findMany({ where: { designId: created.id }, select: { assetId: true } });
    if (!compareAssetMembership(configuration, memberships.map((item) => item.assetId)).consistent) {
      throw new DesignError("DESIGN_UNAVAILABLE", "The saved design failed an integrity check.", 409);
    }
    return { designId: created.id, version: created.version };
  }, { isolationLevel: "Serializable" });
}

const templateSelect={id:true,templateKey:true,version:true,productFamily:true,displayName:true,physicalWidthMm:true,physicalHeightMm:true,orientation:true,decorationMethod:true,outputMetadata:true,customerMockups:true,printAreas:{select:{id:true,printAreaKey:true,displayName:true,surfaceKey:true,physicalWidthMm:true,physicalHeightMm:true,normalizedBounds:true,safeZone:true,bleedZone:true,allowedLayerTypes:true,maxArtworkWidthMm:true,maxArtworkHeightMm:true,outputRequirements:true,sortOrder:true},orderBy:{sortOrder:"asc" as const}}} as const;
type Dimension=number|{toNumber():number};type TemplateRow={id:string;templateKey:string;version:number;productFamily:string;displayName:string;physicalWidthMm:Dimension;physicalHeightMm:Dimension;orientation:string;decorationMethod:string;outputMetadata:unknown;customerMockups:unknown;printAreas:Array<{id:string;printAreaKey:string;displayName:string;surfaceKey:string;physicalWidthMm:Dimension;physicalHeightMm:Dimension;normalizedBounds:unknown;safeZone:unknown;bleedZone:unknown;allowedLayerTypes:unknown;maxArtworkWidthMm:Dimension|null;maxArtworkHeightMm:Dimension|null;outputRequirements:unknown;sortOrder:number}>};
const number=(value:Dimension|null)=>value===null?null:typeof value==="number"?value:value.toNumber();
const templateDto=(value:TemplateRow|null):CustomizationTemplateDefinition|null=>value?{...value,physicalWidthMm:number(value.physicalWidthMm)!,physicalHeightMm:number(value.physicalHeightMm)!,productFamily:value.productFamily as CustomizationTemplateDefinition["productFamily"],orientation:value.orientation as CustomizationTemplateDefinition["orientation"],printAreas:value.printAreas.map((area)=>({...area,physicalWidthMm:number(area.physicalWidthMm)!,physicalHeightMm:number(area.physicalHeightMm)!,maxArtworkWidthMm:number(area.maxArtworkWidthMm),maxArtworkHeightMm:number(area.maxArtworkHeightMm),allowedLayerTypes:Array.isArray(area.allowedLayerTypes)?area.allowedLayerTypes.filter((type):type is string=>typeof type==="string"):[]}))}:null;

export async function saveDesignV2Transaction(database: PrismaClient, input: SaveDesignV2Input, ownerKeyHash: string) {
  return database.$transaction(async(tx)=>{
    const variant=await tx.productVariant.findUnique({where:{id:input.variantId},select:{id:true,status:true,customizationTemplateId:true,printAreas:{select:{customizationPrintArea:{select:{printAreaKey:true}}}},product:{select:{id:true,status:true,customizationEligible:true,productFamily:true,defaultCustomizationTemplateId:true}}}});
    if(!variant||variant.product.id!==input.productId||variant.status!==VariantStatus.ACTIVE||variant.product.status!==ProductStatus.ACTIVE||!variant.product.customizationEligible)throw new DesignError("DESIGN_UNAVAILABLE","This product variant cannot be customized.",409);
    const assignedId=variant.customizationTemplateId??variant.product.defaultCustomizationTemplateId;
    if(!assignedId||assignedId!==input.templateId||variant.product.productFamily!==input.productFamily)throw new DesignError("DESIGN_UNAVAILABLE","This customization template is unavailable for the selected product.",409);
    const template=templateDto(await tx.productCustomizationTemplate.findUnique({where:{id:assignedId},select:templateSelect}));
    if(!template||template.version!==input.templateVersion||template.productFamily!==input.productFamily)throw new DesignError("DESIGN_UNAVAILABLE","This customization template is unavailable for the selected product.",409);
    const allowedKeys=permittedPrintAreaKeys(template.printAreas.map(area=>area.printAreaKey),variant.printAreas.map(area=>area.customizationPrintArea.printAreaKey));
    const effectiveTemplate={...template,printAreas:template.printAreas.filter(area=>allowedKeys.includes(area.printAreaKey))};
    const configuration=canonicalDesignV2({template:effectiveTemplate,productFamily:input.productFamily,surfaces:input.surfaces});
    const {assetIds}=assetIdsFromConfiguration(configuration),assets=await tx.uploadedAsset.findMany({where:{id:{in:assetIds},ownerKeyHash,status:AssetStatus.READY},select:{id:true,sha256:true}});
    if(!assetIds.length||assets.length!==assetIds.length||assets.some((asset)=>!asset.sha256))throw new DesignError("ASSET_UNAVAILABLE","Upload and verify every artwork file before saving.",409);
    const hashes=Object.fromEntries(assets.map((asset)=>[asset.id,asset.sha256!])),designHash=hashDesign(input.productId,input.variantId,configuration,hashes),existing=await tx.design.findFirst({where:{ownerKeyHash,designHash,status:{in:[DesignStatus.READY,DesignStatus.LOCKED]}},select:{id:true,version:true,configuration:true,assetMemberships:{select:{assetId:true}}}});
    if(existing){const membership=compareAssetMembership(existing.configuration,existing.assetMemberships.map((item)=>item.assetId));if(!membership.consistent||JSON.stringify(existing.configuration)!==JSON.stringify(configuration))throw new DesignError("DESIGN_UNAVAILABLE","The saved design failed an integrity check.",409);return{designId:existing.id,version:existing.version};}
    const created=await tx.design.create({data:{productId:input.productId,productVariantId:input.variantId,customizationTemplateId:template.id,status:DesignStatus.READY,configuration:json(configuration),version:1,ownerKeyHash,designHash,printSchemaVersion:1},select:{id:true,version:true}});
    await tx.designAsset.createMany({data:assetIds.map((assetId)=>({designId:created.id,assetId})),skipDuplicates:true});const memberships=await tx.designAsset.findMany({where:{designId:created.id},select:{assetId:true}});if(!compareAssetMembership(configuration,memberships.map((item)=>item.assetId)).consistent)throw new DesignError("DESIGN_UNAVAILABLE","The saved design failed an integrity check.",409);return{designId:created.id,version:created.version};
  },{isolationLevel:"Serializable"});
}
