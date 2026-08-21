import type { EditorTemplate, MockupPlacement, PrintArea } from "./types";

export const heavyweightCoreTeeMediumCalibration = {
  bodyMm: { width: 520.7, height: 736.6 },
  // Development visual bounds for the physical body inside the supplied WebP.
  bodyBounds: { x: .29, y: .16, width: .42, height: .70 },
  frontAsset: "/assets/customizer/apparel/heavyweight-core-tee/5026_Classic_Tee_white_marle.webp",
  futureBackAsset: "/assets/customizer/apparel/heavyweight-core-tee/5026_Classic_Tee_white_marle_back.webp",
  // Deliberately pending manual approval; size derives from physical measurements.
  positions: { "left-chest-v1": { x: .535, y: .285 }, "center-front-v1": { x: .408, y: .325 }, "full-front-v1": { x: .398, y: .235 } },
} as const;

const fallback: Record<string, MockupPlacement> = { "left-chest-v1": { x: .34, y: .26, width: .16, height: .16 }, "center-front-v1": { x: .31, y: .32, width: .38, height: .34 }, "full-front-v1": { x: .25, y: .22, width: .50, height: .58 } };

export function mockupPlacement(template: EditorTemplate, area: PrintArea, productHandle?: string): MockupPlacement {
  if (template.productFamily === "APPAREL" && productHandle === "heavyweight-core-tee") {
    const body = heavyweightCoreTeeMediumCalibration.bodyBounds;
    const position = heavyweightCoreTeeMediumCalibration.positions[area.printAreaKey as keyof typeof heavyweightCoreTeeMediumCalibration.positions] ?? { x: .4, y: .3 };
    return { x: position.x, y: position.y, width: body.width * area.physicalWidthMm / heavyweightCoreTeeMediumCalibration.bodyMm.width, height: body.height * area.physicalHeightMm / heavyweightCoreTeeMediumCalibration.bodyMm.height };
  }
  return fallback[area.printAreaKey] ?? { x: .08, y: .08, width: .84, height: .84 };
}

export function mockupKind(template: EditorTemplate): "shirt" | "bag" | "banner" | "transfer" { if (template.productFamily === "APPAREL") return "shirt"; if (template.productFamily === "PRINTED_PACKAGING") return "bag"; if (template.productFamily === "BANNER") return "banner"; return "transfer"; }
