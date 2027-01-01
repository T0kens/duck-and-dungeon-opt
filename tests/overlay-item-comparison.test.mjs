import test from "node:test";
import assert from "node:assert/strict";
import { needsUpdate, toPlainData } from "../src/overlay-item-comparison.ts";

function shape() {
  return {
    type: "SHAPE", id: "badge", position: { x: 10, y: 20 },
    zIndex: 1, layer: "POINTER", width: 20, height: 20,
    shapeType: "CIRCLE", style: { fillColor: "#fff" }
  };
}

test("overlay updates when a token moves or grows and shrinks", () => {
  const original = shape();
  const moved = { ...original, position: { x: 40, y: 20 } };
  const grown = { ...moved, width: 40, height: 40 };
  const shrunk = { ...grown, width: 10, height: 10 };
  assert.equal(needsUpdate(original, original), false);
  assert.equal(needsUpdate(original, moved), true);
  assert.equal(needsUpdate(moved, grown), true);
  assert.equal(needsUpdate(grown, shrunk), true);
});

test("label dimension and position changes are detected", () => {
  const label = { ...shape(), type: "LABEL", text: { width: 30, height: 10 }, style: {} };
  assert.equal(needsUpdate(label, { ...label, position: { x: 5, y: 20 } }), true);
  assert.equal(needsUpdate(label, { ...label, text: { width: 15, height: 5 } }), true);
});

test("snapshots survive revocation of nested SDK data", () => {
  const { proxy, revoke } = Proxy.revocable({ style: { fontSize: 12 } }, {});
  const snapshot = toPlainData({ text: proxy, position: { x: 1, y: 2 } });
  revoke();
  assert.deepEqual(snapshot.text, { style: { fontSize: 12 } });
});
