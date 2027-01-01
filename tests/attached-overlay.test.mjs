import test from "node:test";
import assert from "node:assert/strict";
import { needsUpdate } from "../src/overlay-item-comparison.ts";

const shape = {
  id: "badge", type: "SHAPE", layer: "POINTER", zIndex: 10,
  position: { x: 1, y: 2 }, scale: { x: 1, y: 1 }, rotation: 0,
  width: 10, height: 10, shapeType: "CIRCLE", style: {},
  locked: true, disableHit: true, attachedTo: "token",
  disableAttachmentBehavior: ["ROTATION"]
};

test("restore non-interactive overlay and parent association", () => {
  assert.equal(needsUpdate(shape, shape), false);
  for (const change of [
    { disableHit: false }, { locked: false }, { attachedTo: undefined },
    { scale: { x: 2, y: 2 } }, { rotation: 90 }
  ]) assert.equal(needsUpdate({ ...shape, ...change }, shape), true);
});
