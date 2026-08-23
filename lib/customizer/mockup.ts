import type { EditorTemplate, MockupPlacement, PrintArea } from "./types";

type TemplateMockupSpec = Readonly<{
  assetUrl?: string;
  asset?: string;
  url?: string;
  src?: string;
  imageUrl?: string;
  image?: string;
  placement?: Partial<MockupPlacement>;
  calibration?: Partial<MockupPlacement>;
  bounds?: Partial<MockupPlacement>;
  printAreaKey?: string;
  surfaceKey?: string;
}>;

type ResolvedMockup = Readonly<{ assetUrl: string; placement: MockupPlacement; isLegacyFallback: boolean }>;

const legacyFallback: Record<string, MockupPlacement> = {
  "left-chest-v1": { x: .34, y: .26, width: .16, height: .16 },
  "center-front-v1": { x: .31, y: .32, width: .38, height: .34 },
  "full-front-v1": { x: .25, y: .22, width: .50, height: .58 },
};

const heavyweightCoreTeeLegacy = {
  bodyMm: { width: 520.7, height: 736.6 },
  bodyBounds: { x: .29, y: .16, width: .42, height: .70 },
  frontAsset: "/assets/customizer/apparel/heavyweight-core-tee/5026_Classic_Tee_white_marle.webp",
  futureBackAsset: "/assets/customizer/apparel/heavyweight-core-tee/5026_Classic_Tee_white_marle_back.webp",
  positions: { "left-chest-v1": { x: .535, y: .285 }, "center-front-v1": { x: .408, y: .325 }, "full-front-v1": { x: .398, y: .235 } },
} as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asPlacement(value: unknown): MockupPlacement | null {
  const record = asRecord(value);
  if (!record) return null;
  const x = Number(record.x);
  const y = Number(record.y);
  const width = Number(record.width);
  const height = Number(record.height);
  if (![x, y, width, height].every(Number.isFinite)) return null;
  return { x, y, width, height };
}

function resolveMockupSpec(template: EditorTemplate, area: PrintArea): TemplateMockupSpec | string | null {
  const mockups = template as EditorTemplate & { customerMockups?: unknown };
  const raw = asRecord((mockups as { customerMockups?: unknown }).customerMockups);
  if (!raw) return null;
  const candidates: Array<string> = [area.printAreaKey, area.surfaceKey, `${template.version}:${area.printAreaKey}`, `${template.templateKey}:${area.printAreaKey}`];
  for (const key of candidates) {
    const value = raw[key];
    if (typeof value === "string" || asRecord(value)) return value as TemplateMockupSpec | string;
  }
  const surfaces = asRecord(raw.surfaces);
  if (surfaces) {
    for (const key of candidates) {
      const value = surfaces[key];
      if (typeof value === "string" || asRecord(value)) return value as TemplateMockupSpec | string;
    }
  }
  return null;
}

export function resolveTemplateMockup(template: EditorTemplate, area: PrintArea, productHandle?: string): ResolvedMockup {
  const configured = resolveMockupSpec(template, area);
  const configuredAsset = typeof configured === "string" ? configured : configured ? configured.assetUrl ?? configured.asset ?? configured.url ?? configured.src ?? configured.imageUrl ?? configured.image : null;
  const configuredPlacement = typeof configured === "string" ? null : configured ? asPlacement(configured.placement) ?? asPlacement(configured.calibration) ?? asPlacement(configured.bounds) : null;
  if (configuredAsset) {
    return {
      assetUrl: configuredAsset,
      placement: configuredPlacement ?? { x: .08, y: .08, width: .84, height: .84 },
      isLegacyFallback: false,
    };
  }
  if (template.productFamily === "APPAREL" && productHandle === "heavyweight-core-tee") {
    const position = heavyweightCoreTeeLegacy.positions[area.printAreaKey as keyof typeof heavyweightCoreTeeLegacy.positions] ?? { x: .4, y: .3 };
    return {
      assetUrl: heavyweightCoreTeeLegacy.frontAsset,
      placement: { x: position.x, y: position.y, width: heavyweightCoreTeeLegacy.bodyBounds.width * area.physicalWidthMm / heavyweightCoreTeeLegacy.bodyMm.width, height: heavyweightCoreTeeLegacy.bodyBounds.height * area.physicalHeightMm / heavyweightCoreTeeLegacy.bodyMm.height },
      isLegacyFallback: true,
    };
  }
  return {
    assetUrl: "",
    placement: legacyFallback[area.printAreaKey] ?? { x: .08, y: .08, width: .84, height: .84 },
    isLegacyFallback: true,
  };
}

export function mockupPlacement(template: EditorTemplate, area: PrintArea, productHandle?: string): MockupPlacement {
  return resolveTemplateMockup(template, area, productHandle).placement;
}

export function mockupAssetUrl(template: EditorTemplate, area: PrintArea, productHandle?: string): string | null {
  const resolved = resolveTemplateMockup(template, area, productHandle);
  return resolved.assetUrl || null;
}

export function mockupKind(template: EditorTemplate): "shirt" | "bag" | "banner" | "transfer" {
  if (template.productFamily === "APPAREL") return "shirt";
  if (template.productFamily === "PRINTED_PACKAGING") return "bag";
  if (template.productFamily === "BANNER") return "banner";
  return "transfer";
}
