import type { EditorTemplate, PrintArea } from "./types";

export type CustomizerSurface = Readonly<{
  key: "front" | "back";
  label: "Front" | "Back";
  printArea: PrintArea | null;
}>;

const surfaceOrder: readonly CustomizerSurface["key"][] = ["front", "back"];

function normalizeSurfaceKey(value: string) {
  return value.trim().toLowerCase();
}

function isFrontSurfaceKey(value: string) {
  const normalized = normalizeSurfaceKey(value);
  return normalized === "front" || normalized.includes("front") || normalized.includes("chest") || normalized.includes("left") || normalized.includes("right");
}

function isBackSurfaceKey(value: string) {
  const normalized = normalizeSurfaceKey(value);
  return normalized === "back" || normalized.includes("back") || normalized === "rear" || normalized.includes("rear");
}

export function surfaceLabel(surfaceKey: string): "Front" | "Back" {
  return isBackSurfaceKey(surfaceKey) ? "Back" : "Front";
}

export function resolveCustomizerSurfaces(template: EditorTemplate): readonly CustomizerSurface[] {
  return surfaceOrder.map((key) => {
    const printArea = template.printAreas.find((area) => key === "back" ? isBackSurfaceKey(area.surfaceKey) : isFrontSurfaceKey(area.surfaceKey)) ?? null;
    return { key, label: key === "back" ? "Back" : "Front", printArea };
  });
}

export function resolveCustomizerSurface(template: EditorTemplate, surfaceKey: string): CustomizerSurface {
  const normalized = isBackSurfaceKey(surfaceKey) ? "back" : "front";
  const printArea = template.printAreas.find((area) => normalized === "back" ? isBackSurfaceKey(area.surfaceKey) : isFrontSurfaceKey(area.surfaceKey)) ?? template.printAreas[0] ?? null;
  return { key: normalized, label: normalized === "back" ? "Back" : "Front", printArea };
}
