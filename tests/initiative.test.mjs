import test from "node:test";
import assert from "node:assert/strict";
import { emptyInitiative, addCombatant, setValue, moveCombatant, sortInitiative, removeCombatant, nextCombatant, readInitiative, findInitiativeCopies, addInitiativeCopies, INITIATIVE_MEMBER_KEY, INITIATIVE_MEMBER_ID_KEY } from "../src/initiative-model.ts";
function fixture() {
  return ["a","b","c"].reduce(addCombatant, emptyInitiative());
}
test("decimal editing never reorders", () => {
  const state = setValue(fixture(), "c", 18.5);
  assert.deepEqual(state.order, ["a","b","c"]);
  assert.equal(state.values.c, 18.5);
});
test("manual ordering is independent and sorting is explicit and stable", () => {
  const state = setValue(setValue(fixture(), "a", 10), "c", 10);
  const moved = moveCombatant(state, "c", 0);
  assert.deepEqual(moved.order, ["c","a","b"]);
  assert.deepEqual(sortInitiative(moved, true).order, ["c","a","b"]);
  assert.deepEqual(sortInitiative(moved, false).order, ["b","c","a"]);
});
test("next wraps round and removal leaves tokens untouched", () => {
  const state = fixture();
  assert.equal(nextCombatant(state, "a").id, "b");
  const wrapped = nextCombatant(state, "c");
  assert.equal(wrapped.id, "a"); assert.equal(wrapped.state.round, 2);
  assert.deepEqual(removeCombatant(state, "b").order, ["a","c"]);
  assert.equal(nextCombatant(emptyInitiative(), null), null);
});
test("invalid metadata and duplicate additions are safe", () => {
  assert.deepEqual(readInitiative(null), emptyInitiative());
  const state = fixture();
  assert.equal(addCombatant(state, "a"), state);
  assert.equal(setValue(state, "a", NaN), state);
});

test("copies join once at the end with the original initiative value", () => {
  const state = setValue(fixture(), "a", 14.5);
  const items = [
    { id: "a", metadata: { [INITIATIVE_MEMBER_KEY]: true, [INITIATIVE_MEMBER_ID_KEY]: "a" } },
    { id: "a-copy", metadata: { [INITIATIVE_MEMBER_KEY]: true, [INITIATIVE_MEMBER_ID_KEY]: "a" } },
    { id: "unrelated" },
    { id: "a-copy-2", metadata: { [INITIATIVE_MEMBER_KEY]: true, [INITIATIVE_MEMBER_ID_KEY]: "a" } }
  ];
  assert.deepEqual(findInitiativeCopies(state, items), ["a-copy", "a-copy-2"]);
  const next = addInitiativeCopies(state, items);
  assert.deepEqual(next.order, ["a", "b", "c", "a-copy", "a-copy-2"]);
  assert.equal(next.values["a-copy"], 14.5);
  assert.equal(addInitiativeCopies(next, items), next);
});

test("removed members and unrelated stamped items do not rejoin", () => {
  const state = removeCombatant(fixture(), "a");
  const items = [
    { id: "a", metadata: { [INITIATIVE_MEMBER_KEY]: true, [INITIATIVE_MEMBER_ID_KEY]: "a" } },
    { id: "copy", metadata: { [INITIATIVE_MEMBER_KEY]: true, [INITIATIVE_MEMBER_ID_KEY]: "a" } }
  ];
  assert.equal(addInitiativeCopies(state, items), state);
});

test("round can be edited or reset to zero without changing order", async () => {
  const { setRound } = await import("../src/initiative-model.ts");
  const state = fixture();
  const reset = setRound(state, 0);
  assert.equal(readInitiative(reset).round, 0);
  assert.deepEqual(reset.order, state.order);
  assert.equal(setRound(reset, -1), reset);
  assert.equal(setRound(reset, 2.5), reset);
  assert.equal(setRound(reset, 7).round, 7);
  assert.equal(nextCombatant(reset, null).state.round, 1);
});

test("resetCombat clears order and values, resets round to 0, and bumps revision", async () => {
  const { resetCombat } = await import("../src/initiative-model.ts");
  const state = setValue(fixture(), "a", 15);
  const cleared = resetCombat(state);
  assert.deepEqual(cleared.order, []);
  assert.deepEqual(cleared.values, {});
  assert.equal(cleared.round, 0);
  assert.equal(cleared.revision, state.revision + 1);
});
