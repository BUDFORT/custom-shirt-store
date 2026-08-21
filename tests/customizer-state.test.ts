import test from "node:test";
import assert from "node:assert/strict";
import { addArtworkLayer, createDesignState, restoreDesignState, selectDesignView, transformArtworkLayer } from "../lib/customizer/state.ts";
import type { ArtworkLayer } from "../lib/customizer/types.ts";
import { designStorageKey, isLocalCustomizerDraftId, parseStoredDraft, shouldApplyDraftOperation, type LocalCustomizerDraftContext, type LocalCustomizerDraftId } from "../lib/customizer/storage.ts";

const template = { id: "template-apparel", version: 1, productFamily: "APPAREL" as const, printAreas: [{ printAreaKey: "left-chest" }, { printAreaKey: "center-front" }] };
const context = (variantId = "variant-a"): LocalCustomizerDraftContext => ({ productId: "product-a", variantId, productHandle: "shirt", selectedColor: "Black", selectedSize: "M", templateId: template.id, templateVersion: template.version, productFamily: template.productFamily, printAreaKeys: template.printAreas.map((area) => area.printAreaKey) });
const layer = (id: string): ArtworkLayer => ({ id, type: "artwork", assetId: `asset-${id}`, name: `${id}.png`, mimeType: "image/png", aspectRatio: 2, visible:true, locked:false, transform:{x:20,y:20,width:50,height:25,rotationDeg:0} });
const newState = () => createDesignState("shirt", "Black", "M", template);

test("template print areas preserve independent artwork placement", () => {
  let state = addArtworkLayer(newState(), layer("chest"));
  state = selectDesignView(state, "center-front");
  state = addArtworkLayer(state, layer("front"));
  state = transformArtworkLayer(state, "center-front", "front", { x: 45, y: 40, width: 40, height: 20,rotationDeg:0 });
  assert.equal(state.placements["left-chest"].layers[0].transform.x, 20);
  assert.equal(state.placements["center-front"].layers[0].transform.x, 45);
});

test("transforms remain inside the selected print boundary", () => {
  const state = transformArtworkLayer(addArtworkLayer(newState(), layer("art")), "left-chest", "art", { x: 90, y: -20, width: 50, height: 25,rotationDeg:0 });
  assert.equal(state.placements["left-chest"].layers[0].transform.x, 90);
  assert.equal(state.placements["left-chest"].layers[0].transform.y, -20);
});

test("template-bound state restores safely and rejects stale template context", () => {
  const state = addArtworkLayer(newState(), layer("art"));
  assert.deepEqual(restoreDesignState(JSON.stringify(state), context()), state);
  assert.equal(restoreDesignState(JSON.stringify({ ...state, templateVersion: 2 }), context()), null);
  assert.equal(restoreDesignState("{bad", context()), null);
});

const draft = (id: string) => `local_${id}` as LocalCustomizerDraftId;
const draftA = draft("11111111-1111-4111-8111-111111111111");
const draftB = draft("22222222-2222-4222-8222-222222222222");
const record = (state: ReturnType<typeof newState>, draftContext: LocalCustomizerDraftContext = context()) => JSON.stringify({ schemaVersion: 2, context: draftContext, state });

test("a different draft remains blank while an explicit same-draft reopen restores only its layers", () => {
  const drafts = new Map<string, string>();
  let designA = addArtworkLayer(newState(), layer("a-chest"));
  designA = addArtworkLayer(selectDesignView(designA, "center-front"), layer("a-front"));
  drafts.set(designStorageKey(draftA), record(designA));
  assert.equal(parseStoredDraft(drafts.get(designStorageKey(draftB)), context()).kind, "missing");
  assert.deepEqual(newState().placements["left-chest"].layers, []);
  const reopened = parseStoredDraft(drafts.get(designStorageKey(draftA)), context());
  assert.deepEqual(reopened.kind === "found" ? reopened.state.placements["center-front"].layers.map(({ id }) => id) : [], ["a-front"]);
});

test("draft context mismatch is discarded without altering the stored design", () => {
  const persisted = record(addArtworkLayer(newState(), layer("a")), context("variant-a"));
  assert.equal(parseStoredDraft(persisted, context("variant-b")).kind, "context-mismatch");
  assert.equal(parseStoredDraft(persisted, context("variant-a")).kind, "found");
});

test("only strict local IDs are accepted and asynchronous work stays draft-bound", () => {
  assert.equal(isLocalCustomizerDraftId(draftA), true);
  assert.equal(isLocalCustomizerDraftId("design-cuid"), false);
  assert.equal(shouldApplyDraftOperation(draftB, draftA), false);
  assert.equal(shouldApplyDraftOperation(draftB, draftB), true);
});
