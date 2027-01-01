import test from "node:test";
import assert from "node:assert/strict";
import {
  formatStatBadgeText,
  hpBarImage,
  hpFillCommands,
  roundedRectCommands,
  shieldCommands,
  statBadgeImage
} from "../src/stat-badge-image.ts";

const decodeSvg = (url) => decodeURIComponent(url.split(",")[1]);

test("native vector path builders generate closed rounded rects, shield, and proportional HP fill", () => {
  const pill = roundedRectCommands(100, 20, 10);
  assert.equal(pill[0][0], 0); // MOVE
  assert.equal(pill[pill.length - 1][0], 5); // CLOSE

  const shield = shieldCommands(24, 24);
  assert.equal(shield[0][0], 0);
  assert.equal(shield[shield.length - 1][0], 5);
  assert.equal(shield[0][1], 0);
  assert.equal(shield[0][2], -12);

  assert.equal(hpFillCommands(90, 14, 0, 12), null);
  const half = hpFillCommands(90, 14, 6, 12);
  assert.ok(half);
  // Half fill spans [-45, 0], so right edge x reaches 0 while left edge starts near -45.
  const xs = half.flatMap(cmd => cmd.length === 3 ? [cmd[1]] : cmd.length === 7 ? [cmd[1], cmd[3], cmd[5]] : []);
  assert.ok(Math.abs(Math.min(...xs) - (-45)) < 1e-6);
  assert.ok(Math.abs(Math.max(...xs) - 0) < 1e-6);
});

test("badge text formatting adds + prefix to THP without doubling", () => {
  assert.equal(formatStatBadgeText("12", "thp"), "+12");
  assert.equal(formatStatBadgeText("+8", "thp"), "+8");
  assert.equal(formatStatBadgeText("12", "ac"), "12");
  assert.equal(formatStatBadgeText("12′", "height"), "12′");
});

test("SVG helpers remain valid for classic HP bar and escaped text", () => {
  const half = hpBarImage(6, 12, 5);
  const halfSvg = decodeSvg(half.url);
  assert.match(halfSvg, /fill="#d94b4b"/);
  assert.match(halfSvg, /6 \/ 12/);
  const image = statBadgeImage("100′", "#318bd4", 1.5);
  assert.match(decodeSvg(image.url), /&apos;|&amp;|100′/);
  assert.match(decodeSvg(statBadgeImage("<", "#ffffff", 1).url), /&lt;/);
});
