import assert from "node:assert/strict";
import test from "node:test";
import { commitHistory, createEditorHistory, redoHistory, transformsEqual, undoHistory } from "../lib/customizer/history.ts";
import { shortcutForKey } from "../lib/customizer/shortcuts.ts";
import { addArtworkLayer, alignLayer, createDesignState, duplicateLayer, reorderLayer, transformArtworkLayer } from "../lib/customizer/state.ts";
import type { ArtworkLayer } from "../lib/customizer/types.ts";

const template = { id: "t", version: 1, productFamily: "APPAREL" as const, printAreas: [{ printAreaKey: "front" }] };
const layer = (id: string): ArtworkLayer => ({ id, type: "artwork", assetId: id, name: id, mimeType: "image/png", aspectRatio: 1, visible: true, locked: false, transform: { x: 20, y: 30, width: 40, height: 20, rotationDeg: 0 } });
const state = () => addArtworkLayer(createDesignState("p", "c", "s", template), layer("a"));

test("alignment uses normalized print-area geometry", () => {
  for (const [action, expected] of [["left", [0, 30]], ["centerX", [30, 30]], ["right", [60, 30]], ["top", [20, 0]], ["centerY", [20, 40]], ["bottom", [20, 80]], ["center", [30, 40]]] as const) {
    const transform = alignLayer(state(), "front", "a", action).placements.front.layers[0].transform;
    assert.deepEqual([transform.x, transform.y], expected);
  }
});

test("ordering actions retain deterministic canonical array order", () => {
  let current = addArtworkLayer(state(), layer("b"));
  current = reorderLayer(current, "front", "a", "front");
  assert.deepEqual(current.placements.front.layers.map((item) => item.id), ["b", "a"]);
  current = reorderLayer(current, "front", "a", "back");
  assert.deepEqual(current.placements.front.layers.map((item) => item.id), ["a", "b"]);
  current = duplicateLayer(current, "front", "a", "c");
  assert.deepEqual(current.placements.front.layers.map((item) => item.id), ["a", "c", "b"]);
});

test("rotation and transforms normalize and locked layers reject transforms", () => {
  let current = transformArtworkLayer(state(), "front", "a", { x: 10, y: 20, width: 40, height: 20, rotationDeg: -15 });
  assert.equal(current.placements.front.layers[0].transform.rotationDeg, 345);
  current = { ...current, placements: { front: { layers: [{ ...current.placements.front.layers[0], locked: true }] } } };
  assert.equal(transformArtworkLayer(current, "front", "a", { x: 30, y: 30, width: 40, height: 20, rotationDeg: 20 }).placements.front.layers[0].transform.x, 10);
});

test("keyboard mapping supports commands and protects typing", () => {
  assert.equal(shortcutForKey({ key: "d", ctrlKey: true }), "duplicate");
  assert.equal(shortcutForKey({ key: "ArrowLeft" }), "nudge-left");
  assert.equal(shortcutForKey({ key: "Backspace" }, true), null);
  assert.equal(shortcutForKey({ key: "z", metaKey: true, shiftKey: true }), "redo");
});

test("a completed move creates one history entry and undo redo restore domain state", () => {
  const initial = state();
  const moved = transformArtworkLayer(initial, "front", "a", { x: 35, y: 30, width: 40, height: 20, rotationDeg: 0 });
  const history = commitHistory(createEditorHistory(), initial, moved, !transformsEqual(initial.placements.front.layers[0].transform, moved.placements.front.layers[0].transform));
  assert.equal(history.past.length, 1);
  const undone = undoHistory(history, moved)!;
  assert.deepEqual(undone.state, initial);
  const redone = redoHistory(undone.history, undone.state)!;
  assert.deepEqual(redone.state, moved);
  const movedAgain = transformArtworkLayer(moved, "front", "a", { x: 50, y: 30, width: 40, height: 20, rotationDeg: 0 });
  const second = commitHistory(redone.history, moved, movedAgain, true);
  assert.equal(second.past.length, 2);
  assert.deepEqual(undoHistory(second, movedAgain)!.state, moved);
});

test("resize and rotation use one history entry while no-op transforms do not", () => {
  for (const dimensions of [[100, 100], [60, 100]]) {
    const initial = state();
    const resized = transformArtworkLayer(initial, "front", "a", { x: 20, y: 30, width: 50, height: 25, rotationDeg: 0 });
    const first = commitHistory(createEditorHistory(), initial, resized, true);
    assert.equal(first.past.length, 1, `resize ${dimensions.join("x")}`);
    assert.deepEqual(undoHistory(first, resized)!.state, initial);
    const rotated = transformArtworkLayer(resized, "front", "a", { x: 20, y: 30, width: 50, height: 25, rotationDeg: -10 });
    const second = commitHistory(first, resized, rotated, true);
    assert.equal(rotated.placements.front.layers[0].transform.rotationDeg, 350);
    assert.equal(second.past.length, 2);
    assert.equal(commitHistory(second, rotated, rotated, false).past.length, 2);
  }
});

test("locked layers cannot create a direct-transform history entry", () => {
  const initial = state();
  const locked = { ...initial, placements: { front: { layers: [{ ...initial.placements.front.layers[0], locked: true }] } } };
  const attempted = transformArtworkLayer(locked, "front", "a", { x: 40, y: 40, width: 50, height: 25, rotationDeg: 15 });
  assert.deepEqual(attempted, locked);
  assert.equal(commitHistory(createEditorHistory(), locked, attempted, !transformsEqual(locked.placements.front.layers[0].transform, attempted.placements.front.layers[0].transform)).past.length, 0);
});
