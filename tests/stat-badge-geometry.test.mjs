import test from "node:test";
import assert from "node:assert/strict";
import {
  statBadgeWidth,
  hpNumberFontSize,
  hpLabelUnit,
  tokenStatUnit,
  hpLabelWidth,
  imageTokenUnrotatedCenter,
  TOKEN_HP_NUMBER_SIZE_RATIO,
  TOKEN_HP_LABEL_HEIGHT_RATIO,
  TOKEN_HP_BOTTOM_INSET_RATIO,
  TOKEN_STAT_BADGE_SIZE_RATIO,
  TOKEN_BADGE_TO_HP_GAP_RATIO
} from "../src/stat-badge-geometry.ts";

test("semantic badges give balanced width and widen for longer values", () => {
  assert.equal(statBadgeWidth("ac", "12", 20), 20);
  assert.ok(statBadgeWidth("ac", "100", 20) > 20);
  assert.ok(statBadgeWidth("thp", "12", 20) > 20);
  assert.ok(statBadgeWidth("thp", "1000", 20) > statBadgeWidth("thp", "100", 20));
  assert.ok(statBadgeWidth("height", "12′", 20) > 20);
  assert.ok(statBadgeWidth("height", "-12′", 20) > statBadgeWidth("height", "12′", 20));
  assert.ok(statBadgeWidth("height", "100′", 20) > statBadgeWidth("height", "99′", 20));
  assert.ok(statBadgeWidth("height", "1000′", 20) > statBadgeWidth("height", "100′", 20));
});

test("token overlays stay compact, separated, and flush inside the bottom edge", () => {
  assert.equal(hpLabelUnit(100, 1, 1), 100);
  assert.equal(hpLabelUnit(100, 2, 2), 200);
  assert.equal(tokenStatUnit(300, 300), 300); // Native 2x2 asset at scale 1
  assert.equal(tokenStatUnit(150, 300), 150); // Tall 1x2 standee stays compact
  assert.equal(hpLabelWidth(tokenStatUnit(300, 300), 300), 276);
  assert.equal(TOKEN_HP_LABEL_HEIGHT_RATIO, 0.17);
  assert.ok(TOKEN_HP_BOTTOM_INSET_RATIO > 0 && TOKEN_HP_BOTTOM_INSET_RATIO < 0.05);
  assert.ok(TOKEN_BADGE_TO_HP_GAP_RATIO >= 0.03);
  assert.equal(hpLabelWidth(100, 200), 92);
  assert.ok(Math.abs(hpLabelWidth(100, 80) - 75.2) < 1e-9);
  assert.equal(TOKEN_STAT_BADGE_SIZE_RATIO, 0.175);
});

test("unrotated token center accounts for non-centered grid offset and scale", () => {
  assert.deepEqual(
    imageTokenUnrotatedCenter({ x: 50, y: 100 }, 200, 400, 100, { x: 100, y: 200 }, 150, { x: 1, y: 1 }),
    { x: 50, y: 100 }
  );
  // Pivot near bottom (y = 300 of 400) means geometric center sits higher in world space.
  assert.deepEqual(
    imageTokenUnrotatedCenter({ x: 50, y: 100 }, 200, 400, 100, { x: 100, y: 300 }, 100, { x: 1, y: 1 }),
    { x: 50, y: 0 }
  );
  // Mirrored X scale flips horizontal offset delta accurately.
  assert.deepEqual(
    imageTokenUnrotatedCenter({ x: 50, y: 100 }, 200, 200, 100, { x: 50, y: 100 }, 100, { x: -2, y: 1 }),
    { x: -50, y: 100 }
  );
});

test("HP numbers scale safely within narrow tokens", () => {
  assert.ok(Math.abs(TOKEN_HP_NUMBER_SIZE_RATIO - 0.18 * 0.34 * 2) < 1e-9);
  assert.ok(Math.abs(hpNumberFontSize(100, 100, "12 / 12") - 8.262) < 1e-9);
  assert.ok(hpNumberFontSize(20, 100, "100 / 100") < 12.24);
});
