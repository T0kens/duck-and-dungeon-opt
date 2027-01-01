import test from "node:test";
import assert from "node:assert/strict";
import { SceneStore } from "../src/scene-store.ts";
import { RevisionGate, shouldClearTurn } from "../src/turn-reconciliation.ts";

test("scene snapshots are detached and replaced by ID", () => {
  const store = new SceneStore();
  store.begin();
  const items = [{ id: "a", position: { x: 1, y: 2 } }];
  store.replace(items);
  items[0].position.x = 9;
  assert.equal(store.get("a").position.x, 1);
  store.replace([{ id: "b" }]);
  assert.equal(store.get("a"), undefined);
  assert.equal(store.get("b").id, "b");
});

test("scene generations invalidate old work", () => {
  const store = new SceneStore();
  const old = store.begin();
  store.end();
  assert.equal(store.replace([]), null);
  store.begin();
  assert.equal(store.isCurrent(old), false);
});

test("stale deletion cannot clear a newer turn", () => {
  const old = { tokenId: "a", updatedAt: 1, updatedBy: "p" };
  const next = { tokenId: "b", updatedAt: 2, updatedBy: "p" };
  assert.equal(shouldClearTurn(old, next, false), false);
  assert.equal(shouldClearTurn(old, old, true), false);
  assert.equal(shouldClearTurn(old, old, false), true);
  assert.equal(shouldClearTurn(old, { ...old, updatedAt: 3 }, false), false);
});

test("new requests invalidate old asynchronous tickets", () => {
  const gate = new RevisionGate();
  const first = gate.next();
  const second = gate.next();
  assert.equal(gate.current(first), false);
  assert.equal(gate.current(second), true);
});

test("marker geometry preserves aspect ratio and rejects invalid dimensions", async () => {
  const { markerGeometry } = await import("../src/marker-geometry.ts");
  assert.deepEqual(markerGeometry(4, 2), { scale: { x: 1, y: 0.5 }, imageDpi: 250 });
  assert.deepEqual(markerGeometry(2, 4), { scale: { x: 0.5, y: 1 }, imageDpi: 250 });
  assert.equal(markerGeometry(0, 2), null);
  assert.equal(markerGeometry(Infinity, 2), null);
});

test("marker includes current token scale when activated", async () => {
  const { markerGeometry } = await import("../src/marker-geometry.ts");
  assert.deepEqual(markerGeometry(4, 2, { x: 2, y: 2 }), {
    scale: { x: 2, y: 1 }, imageDpi: 250
  });
  assert.deepEqual(markerGeometry(4, 2, { x: -2, y: 3 }), {
    scale: { x: 2, y: 1.5 }, imageDpi: 250
  });
  assert.equal(markerGeometry(4, 2, { x: NaN, y: 1 }), null);
});
