import type { DesignState } from "./types.ts";
import { restoreDesignState } from "./state.ts";

const DB_NAME = "threadform-customizer";
const ASSET_STORE = "artwork-assets";
const DESIGN_STORE = "design-drafts";
const LOCAL_DRAFT_PREFIX = "local_";
const LOCAL_DRAFT_ID = /^local_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Browser-only editing identity. This is deliberately not a persisted server Design.id. */
export type LocalCustomizerDraftId = string & { readonly __localCustomizerDraftId: unique symbol };
export type LocalCustomizerDraftContext = Readonly<{ productId: string; variantId: string; productHandle: string; selectedColor: string; selectedSize: string; templateId:string;templateVersion:number;productFamily:DesignState["productFamily"];printAreaKeys:readonly string[] }>;
type StoredDraft = Readonly<{ schemaVersion: 2; context: LocalCustomizerDraftContext; state: DesignState }>;
export type StoredDraftResult = Readonly<{ kind: "missing" | "invalid" | "context-mismatch" }> | Readonly<{ kind: "found"; state: DesignState }>;

export function createLocalCustomizerDraftId(): LocalCustomizerDraftId {
  return `${LOCAL_DRAFT_PREFIX}${crypto.randomUUID()}` as LocalCustomizerDraftId;
}

export function isLocalCustomizerDraftId(value: string | undefined): value is LocalCustomizerDraftId {
  return typeof value === "string" && LOCAL_DRAFT_ID.test(value);
}

export const designStorageKey = (draftId: LocalCustomizerDraftId) => `threadform.customizer.v2.${encodeURIComponent(draftId)}`;
export const sameDraftContext = (left: LocalCustomizerDraftContext, right: LocalCustomizerDraftContext) => left.productId === right.productId && left.variantId === right.variantId && left.productHandle === right.productHandle && left.selectedColor === right.selectedColor && left.selectedSize === right.selectedSize && left.templateId===right.templateId&&left.templateVersion===right.templateVersion&&left.productFamily===right.productFamily&&JSON.stringify(left.printAreaKeys)===JSON.stringify(right.printAreaKeys);
export const shouldApplyDraftOperation = (activeDraftId: LocalCustomizerDraftId, operationDraftId: LocalCustomizerDraftId) => activeDraftId === operationDraftId;

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(ASSET_STORE)) request.result.createObjectStore(ASSET_STORE);
      if (!request.result.objectStoreNames.contains(DESIGN_STORE)) request.result.createObjectStore(DESIGN_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function put(store: string, key: string, value: unknown) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, "readwrite");
      transaction.objectStore(store).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

async function get(store: string, key: string) {
  const db = await database();
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(store, "readonly").objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export function parseStoredDraft(value: unknown, expected: LocalCustomizerDraftContext): StoredDraftResult {
  if (typeof value !== "string") return { kind: "missing" };
  try {
    const stored = JSON.parse(value) as Partial<StoredDraft>;
    if (stored.schemaVersion !== 2 || !stored.context || !stored.state) return { kind: "invalid" };
    if (!sameDraftContext(stored.context, expected)) return { kind: "context-mismatch" };
    const state = restoreDesignState(JSON.stringify(stored.state), expected);
    return state ? { kind: "found", state } : { kind: "invalid" };
  } catch { return { kind: "invalid" }; }
}

/** v1 deterministic variant keys are intentionally ignored; no automatic migration is safe. */
export async function loadStoredDraft(draftId: LocalCustomizerDraftId, expected: LocalCustomizerDraftContext) {
  try { return parseStoredDraft(await get(DESIGN_STORE, designStorageKey(draftId)), expected); }
  catch { return { kind: "missing" } as const; }
}

export async function saveStoredDraft(draftId: LocalCustomizerDraftId, context: LocalCustomizerDraftContext, state: DesignState) {
  try { await put(DESIGN_STORE, designStorageKey(draftId), JSON.stringify({ schemaVersion: 2, context, state } satisfies StoredDraft)); return true; }
  catch { return false; }
}

export async function saveArtworkAsset(assetId: string, file: Blob) { await put(ASSET_STORE, assetId, file); }
export async function loadArtworkAsset(assetId: string) { const value = await get(ASSET_STORE, assetId); return value instanceof Blob ? value : null; }
