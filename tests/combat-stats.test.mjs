import test from "node:test";
import assert from "node:assert/strict";
import {
  applyHpAdjustment,
  deleteCombatStats,
  getCombatStatsStorageKey,
  getCombatStatsStoragePrefix,
  getPlayerHpBarPercent,
  getPlayerAcMap,
  getPlayerHpMap,
  isCombatStats,
  mergeLegacyCombatStats,
  copyCombatStatsForItems,
  needsCombatStatsSync,
  COMBAT_STATS_TOKEN_ID_KEY,
  readCombatStats,
  writeCombatStats
} from "../src/combat-stats.ts";

test("copied tokens receive independent stats once", () => {
  const stats = { a: { hp: { current: 6, maximum: 10, temporary: 2 }, ac: 14,
    height: 5, deathSaves: { successes: 1, failures: 0 } } };
  const items = [{ id: "a", metadata: { [COMBAT_STATS_TOKEN_ID_KEY]: "a" } },
    { id: "b", metadata: { [COMBAT_STATS_TOKEN_ID_KEY]: "a" } }, { id: "other" }];
  assert.equal(needsCombatStatsSync(stats, items), true);
  const copied = copyCombatStatsForItems(stats, items);
  assert.deepEqual(copied.b, stats.a);
  copied.b.hp.current = 1;
  copied.b.deathSaves.failures = 2;
  assert.equal(stats.a.hp.current, 6);
  assert.equal(stats.a.deathSaves.failures, 0);
  assert.equal(copyCombatStatsForItems(copied, items), copied);
  assert.equal(copied.other, undefined);
});

test("legacy published stats are recovered without replacing current stats", () => {
  const current = { a: { hp: { current: 4, maximum: 10, temporary: 2 }, ac: 15 } };
  const merged = mergeLegacyCombatStats(current,
    { a: { current: 1, maximum: 10, temporary: 0 }, b: { current: 8, maximum: 12, temporary: 3 } },
    { b: 0, c: 17 }, { b: -10, invalid: 0 });
  assert.deepEqual(merged.a, current.a);
  assert.deepEqual(merged.b, { hp: { current: 8, maximum: 12, temporary: 3 }, ac: 0, height: -10 });
  assert.equal(merged.c.ac, 17);
  assert.equal(merged.invalid, undefined);
});

function createStorage() {
  const values = new Map();
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; }
  };
}

const scope = { roomId: "room-1", sceneId: "scene-1", tokenId: "token-1" };

test("storage keys are scoped to room, scene, and token", () => {
  const key = getCombatStatsStorageKey(scope);
  assert.notEqual(key, getCombatStatsStorageKey({ ...scope, sceneId: "scene-2" }));
  assert.notEqual(key, getCombatStatsStorageKey({ ...scope, tokenId: "token-2" }));
  assert.ok(key.startsWith(getCombatStatsStoragePrefix({ roomId: scope.roomId, sceneId: scope.sceneId })));
  assert.notEqual(
    getCombatStatsStoragePrefix({ roomId: scope.roomId, sceneId: scope.sceneId }),
    getCombatStatsStoragePrefix({ roomId: scope.roomId, sceneId: "scene-2" })
  );
});

test("valid stats round-trip through local storage", () => {
  const storage = createStorage();
  const stats = { hp: { current: 17, maximum: 24, temporary: 5 }, ac: 16, height: 5 };
  writeCombatStats(storage, scope, stats);
  assert.deepEqual(readCombatStats(storage, scope), stats);
  const zeroAcStats = { hp: null, ac: 0 };
  writeCombatStats(storage, { ...scope, tokenId: "zero-ac-token" }, zeroAcStats);
  assert.deepEqual(readCombatStats(storage, { ...scope, tokenId: "zero-ac-token" }), zeroAcStats);
});

test("invalid or corrupted records are not returned", () => {
  const storage = createStorage();
  storage.setItem(getCombatStatsStorageKey(scope), "{broken");
  assert.equal(readCombatStats(storage, scope), null);
  assert.equal(isCombatStats({ hp: { current: -1, maximum: 20, temporary: 0 }, ac: 12 }), false);
  assert.equal(isCombatStats({ hp: { current: 2, maximum: 0, temporary: 0 }, ac: 12 }), false);
  assert.equal(isCombatStats({ hp: null, ac: Infinity }), false);
  assert.equal(isCombatStats({ hp: null, ac: -1 }), false);
  assert.equal(isCombatStats({ hp: null, ac: 0 }), true);
  assert.equal(isCombatStats({ hp: null, ac: 0, height: 5 }), true);
  assert.equal(isCombatStats({ hp: null, ac: 0, height: 0 }), true);
  assert.equal(isCombatStats({ hp: null, ac: 0, height: -2 }), true);
  assert.equal(isCombatStats({ hp: null, ac: 0, height: Infinity }), false);
});

test("invalid stats cannot be written", () => {
  const storage = createStorage();
  assert.throws(() => writeCombatStats(storage, scope, {
    hp: { current: 10, maximum: 0, temporary: 0 },
    ac: 12
  }));
});

test("player HP bar exposes only a clamped percentage", () => {
  assert.equal(getPlayerHpBarPercent({ hp: { current: 15, maximum: 30, temporary: 8 }, ac: 18 }), 50);
  assert.equal(getPlayerHpBarPercent({ hp: { current: 40, maximum: 30, temporary: 0 }, ac: null }), 100);
  assert.equal(getPlayerHpBarPercent({ hp: { current: 0, maximum: 30, temporary: 0 }, ac: 12 }), 0);
  assert.equal(getPlayerHpBarPercent({ hp: null, ac: 12 }), null);
});

test("player AC map shares zero and positive AC values from the current room and scene", () => {
  const storage = createStorage();
  writeCombatStats(storage, scope, { hp: null, ac: 18, height: 5 });
  writeCombatStats(storage, { ...scope, tokenId: "token-2" }, { hp: null, ac: 0, height: null });
  writeCombatStats(storage, { ...scope, tokenId: "token-3" }, { hp: null, ac: null, height: 6.5 });
  writeCombatStats(storage, { ...scope, sceneId: "scene-2", tokenId: "token-4" }, { hp: null, ac: 20 });

  assert.deepEqual(getPlayerAcMap(storage, { roomId: scope.roomId, sceneId: scope.sceneId }), {
    "token-1": 18,
    "token-2": 0
  });
});

test("records can be deleted without affecting other tokens", () => {
  const storage = createStorage();
  writeCombatStats(storage, scope, { hp: null, ac: 15 });
  deleteCombatStats(storage, scope);
  assert.equal(readCombatStats(storage, scope), null);
});


test("shared player HP map contains current, maximum and temporary HP for Token rendering", () => {
  const storage = createStorage();
  writeCombatStats(storage, scope, { hp: { current: 9, maximum: 24, temporary: 6 }, ac: 18 });
  writeCombatStats(storage, { ...scope, tokenId: "token-2" }, { hp: null, ac: 15 });
  writeCombatStats(storage, { ...scope, sceneId: "scene-2" }, { hp: { current: 1, maximum: 5, temporary: 0 }, ac: null });
  assert.deepEqual(getPlayerHpMap(storage, { roomId: scope.roomId, sceneId: scope.sceneId }), {
    "token-1": { current: 9, maximum: 24, temporary: 6 }
  });
});


test("damage consumes temporary HP before current HP", () => {
  assert.deepEqual(applyHpAdjustment({ current: 30, maximum: 40, temporary: 5 }, -8), {
    current: 27, maximum: 40, temporary: 0
  });
  assert.deepEqual(applyHpAdjustment({ current: 4, maximum: 40, temporary: 0 }, -12), {
    current: 0, maximum: 40, temporary: 0
  });
});

test("healing increases current HP but never exceeds maximum HP", () => {
  assert.deepEqual(applyHpAdjustment({ current: 20, maximum: 40, temporary: 5 }, 12), {
    current: 32, maximum: 40, temporary: 5
  });
  assert.deepEqual(applyHpAdjustment({ current: 35, maximum: 40, temporary: 0 }, 12), {
    current: 40, maximum: 40, temporary: 0
  });
});
