import test from "node:test";
import assert from "node:assert/strict";
import { CONDITION_DISPLAY_KEY } from "../src/constants.ts";
import {
  computeConditionBadgeLayout,
  isConditionDisplayEnabled,
  isLikelyEmoji,
  visibleConditionMarkers
} from "../src/condition-badge-layout.ts";
import { STANDARD_CONDITIONS, normalizeCondition } from "../src/condition-defaults.ts";

test("show conditions on token defaults to enabled unless explicitly false", () => {
  assert.equal(isConditionDisplayEnabled(undefined), true);
  assert.equal(isConditionDisplayEnabled({}), true);
  assert.equal(isConditionDisplayEnabled({ [CONDITION_DISPLAY_KEY]: true }), true);
  assert.equal(isConditionDisplayEnabled({ [CONDITION_DISPLAY_KEY]: false }), false);
});

test("emoji detection distinguishes pictographs from letter badges", () => {
  for (const emoji of ["☠️", "⚡", "🙈", "⭐", "⛓️", "⬇️"]) {
    assert.equal(isLikelyEmoji(emoji), true, `Expected emoji for ${emoji}`);
  }
  for (const text of ["P", "PR", "+2", "B", "?"]) {
    assert.equal(isLikelyEmoji(text), false, `Expected text for ${text}`);
  }
});

test("visible markers cap at 3 + overflow when more than 4 are active", () => {
  const sample = (count) => Array.from({ length: count }, (_, i) => ({
    id: `c-${i}`,
    name: `Cond ${i}`,
    color: "#ffffff",
    icon: i === 0 ? "⚡" : `L${i}`
  }));

  assert.equal(visibleConditionMarkers(sample(4)).length, 4);
  const five = visibleConditionMarkers(sample(5));
  assert.equal(five.length, 4);
  assert.equal(five[3].symbol, "+2");
  assert.equal(five[3].isOverflow, true);
  assert.equal(five[0].isEmoji, true);
  assert.equal(five[1].isEmoji, false);
});

test("top-left layout places icons left-to-right above the token and shrinks to fit narrow tokens", () => {
  const slots = computeConditionBadgeLayout({ x: 100, y: 100 }, 150, 150, 150, { x: 1, y: 1 }, 4);
  assert.equal(slots.length, 4);
  // Bottom edge of every icon stays strictly above the token's top edge (100 - 75 = 25).
  assert.ok(slots[0].y + slots[0].size / 2 < 25);
  assert.ok(slots[0].x - slots[0].size / 2 >= 25);
  assert.ok(slots[0].x < slots[1].x && slots[1].x < slots[2].x && slots[2].x < slots[3].x);
  assert.equal(slots[0].y, slots[3].y);
  // Last badge stays inside right edge (100 + 75 = 175).
  assert.ok(slots[3].x + slots[3].size / 2 <= 175.001);

  const narrow = computeConditionBadgeLayout({ x: 100, y: 100 }, 60, 180, 100, { x: 1, y: 1 }, 4);
  assert.ok(narrow[0].x - narrow[0].size / 2 >= 70);
  assert.ok(narrow[3].x + narrow[3].size / 2 <= 130.001);
  assert.ok(narrow[0].y + narrow[0].size / 2 < 10);
});

test("normalizeCondition applies scene-level standard icon and color overrides", () => {
  const poisoned = STANDARD_CONDITIONS.find(c => c.id === "poisoned");
  assert.ok(poisoned);
  const overridden = normalizeCondition(poisoned, [], { poisoned: "#10b981" }, { poisoned: "P" });
  assert.equal(overridden.color, "#10b981");
  assert.equal(overridden.icon, "P");

  const fallback = normalizeCondition(poisoned, [], {}, {});
  assert.equal(fallback.icon, poisoned.icon);
  assert.equal(fallback.color, poisoned.color);
});
