import test from "node:test";
import assert from "node:assert/strict";
import { isDeathSaves, resolveDeathSave } from "../src/death-saves.ts";
import { isCombatStats } from "../src/combat-stats.ts";

const empty = { successes: 0, failures: 0 };
test("death saves apply d20 outcomes", () => {
  assert.equal(resolveDeathSave(empty, 1).saves.failures, 2);
  assert.equal(resolveDeathSave(empty, 9).saves.failures, 1);
  assert.equal(resolveDeathSave(empty, 10).saves.successes, 1);
  assert.equal(resolveDeathSave(empty, 19).saves.successes, 1);
  assert.equal(resolveDeathSave(empty, 20).recover, true);
});
test("terminal saves stop rolls and counts stay bounded", () => {
  assert.equal(resolveDeathSave({ successes: 0, failures: 2 }, 1).saves.failures, 3);
  assert.throws(() => resolveDeathSave({ successes: 3, failures: 0 }, 10));
  assert.throws(() => resolveDeathSave({ successes: 0, failures: 3 }, 10));
  assert.throws(() => resolveDeathSave(empty, 21));
});
test("legacy stats and valid death saves are accepted", () => {
  assert.equal(isDeathSaves({ successes: 4, failures: 0 }), false);
  assert.equal(isCombatStats({ hp: null, ac: null }), true);
  assert.equal(isCombatStats({ hp: { current: 0, maximum: 10, temporary: 0 }, ac: null, deathSaves: empty }), true);
});
