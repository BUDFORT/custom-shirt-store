import "server-only";
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { paidAssetReferences } from "./references.ts";

type Mode = "dry_run" | "repair";
type Row = { id: string; designId: string | null; designSnapshot: unknown };
const line = (row: Row) => ({ lineIdentity: "historical", productId: "historical", productVariantId: "historical", designId: row.designId, skuSnapshot: "historical", productNameSnapshot: "historical", variantDescriptionSnapshot: "historical", quantity: 1, unitPriceCents: 0, designSnapshot: row.designSnapshot as never });
export async function backfillOrderItemAssetReferences(database: PrismaClient, input: { mode: Mode; batchSize?: number; cursor?: string }) {
  const batchSize = Math.min(Math.max(input.batchSize ?? 100, 1), 500);
  const rows = await database.orderItem.findMany({ where: { designId: { not: null } }, orderBy: { id: "asc" }, take: batchSize + 1, ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}), select: { id: true, designId: true, designSnapshot: true } });
  const page = rows.slice(0, batchSize); let proposed = 0, created = 0, malformed = 0, inconsistent = 0;
  for (const row of page) {
    let references; try { references = paidAssetReferences(line(row)); } catch { malformed++; continue; }
    proposed += references.length;
    const existing = await database.orderItemAssetReference.findMany({ where: { orderItemId: row.id }, select: { sourceAssetId: true, sha256: true } });
    const expected = new Set(references.map((reference) => `${reference.sourceAssetId}:${reference.sha256}`));
    if (existing.some((reference) => !expected.has(`${reference.sourceAssetId}:${reference.sha256}`))) { inconsistent++; continue; }
    if (input.mode === "repair") { const result = await database.orderItemAssetReference.createMany({ data: references.map((reference) => ({ orderItemId: row.id, ...reference })), skipDuplicates: true }); created += result.count; }
  }
  return { scanned: page.length, proposed, created, malformed, inconsistent, nextCursor: rows.length > batchSize ? page.at(-1)?.id ?? null : null };
}
export const referenceBackfillJson = (value: unknown) => value as Prisma.InputJsonValue;
