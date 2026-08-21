import { parseAnyCanonicalDesign } from "./canonical.ts";

export type MembershipComparison = {
  expected: string[];
  actual: string[];
  missing: string[];
  extra: string[];
  duplicateLayerReferences: number;
  consistent: boolean;
};

export function assetIdsFromConfiguration(value: unknown) {
  const configuration = parseAnyCanonicalDesign(value);
  const all = configuration.schemaVersion === 1 ? [...configuration.views.front.layers, ...configuration.views.back.layers].filter((layer)=>layer.type==="artwork").map((layer) => layer.assetId) : configuration.surfaces.flatMap((surface) => surface.layers.filter((layer)=>layer.type==="artwork").map((layer) => layer.assetId));
  return { assetIds: [...new Set(all)].sort(), duplicateLayerReferences: all.length - new Set(all).size };
}

export function compareAssetMembership(value: unknown, actualIds: readonly string[]): MembershipComparison {
  const { assetIds: expected, duplicateLayerReferences } = assetIdsFromConfiguration(value);
  const actual = [...new Set(actualIds)].sort();
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const missing = expected.filter((id) => !actualSet.has(id));
  const extra = actual.filter((id) => !expectedSet.has(id));
  return { expected, actual, missing, extra, duplicateLayerReferences, consistent: missing.length === 0 && extra.length === 0 };
}
