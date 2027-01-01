import type { PathCommand } from "@owlbear-rodeo/sdk";

export type StatBadgeVariant = "ac" | "thp" | "height" | "default";

const MOVE = 0;
const LINE = 1;
const CUBIC = 4;
const CLOSE = 5;
const KAPPA = 0.5522847498;

/** Native Owlbear Path commands for a rounded rectangle / capsule centered at (0, 0). */
export function roundedRectCommands(
  width: number,
  height: number,
  radius: number,
  offsetX = 0,
  offsetY = 0
): PathCommand[] {
  const hw = Math.max(0, width / 2);
  const hh = Math.max(0, height / 2);
  const r = Math.max(0, Math.min(radius, hw, hh));
  const k = r * KAPPA;
  const left = offsetX - hw;
  const right = offsetX + hw;
  const top = offsetY - hh;
  const bottom = offsetY + hh;

  return [
    [MOVE, left + r, top],
    [LINE, right - r, top],
    [CUBIC, right - r + k, top, right, top + r - k, right, top + r],
    [LINE, right, bottom - r],
    [CUBIC, right, bottom - r + k, right - r + k, bottom, right - r, bottom],
    [LINE, left + r, bottom],
    [CUBIC, left + r - k, bottom, left, bottom - r + k, left, bottom - r],
    [LINE, left, top + r],
    [CUBIC, left, top + r - k, left + r - k, top, left + r, top],
    [CLOSE]
  ];
}

/** Native Owlbear Path commands for a heater shield silhouette centered at (0, 0). */
export function shieldCommands(width: number, height: number): PathCommand[] {
  const hw = Math.max(0, width / 2);
  const hh = Math.max(0, height / 2);
  return [
    [MOVE, 0, -hh],
    [LINE, hw, -hh * 0.72],
    [LINE, hw, hh * 0.08],
    [CUBIC, hw, hh * 0.56, hw * 0.52, hh * 0.85, 0, hh],
    [CUBIC, -hw * 0.52, hh * 0.85, -hw, hh * 0.56, -hw, hh * 0.08],
    [LINE, -hw, -hh * 0.72],
    [CLOSE]
  ];
}

/** Native Owlbear Path commands for an HP bar fill left-aligned inside the inner track. */
export function hpFillCommands(
  innerWidth: number,
  innerHeight: number,
  current: number,
  maximum: number
): PathCommand[] | null {
  const fraction = maximum > 0 ? Math.max(0, Math.min(1, current / maximum)) : 0;
  const fillWidth = innerWidth * fraction;
  if (fillWidth <= 0.01) return null;
  const offsetX = -innerWidth / 2 + fillWidth / 2;
  return roundedRectCommands(fillWidth, innerHeight, Math.min(innerHeight * 0.36, fillWidth / 2), offsetX, 0);
}

/** Format badge text cleanly (THP always carries a leading +). */
export function formatStatBadgeText(value: string, variant: StatBadgeVariant = "default"): string {
  return variant === "thp" && !value.startsWith("+") ? `+${value}` : value;
}

const escapeXml = (value: string): string =>
  value.replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[c] ?? c);

const safeColor = (color: string, fallback = "#888888"): string =>
  /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;

const toSvgDataUrl = (svg: string) =>
  "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

function fitFontSize(text: string, availableWidth: number, maxSize: number, charWidthFactor = 0.60): number {
  const safeLen = Math.max(1, text.length);
  return Math.max(240, Math.min(maxSize, Math.round(availableWidth / (safeLen * charWidthFactor))));
}

/** Pure SVG helper kept for preview/export; live Owlbear canvas uses native Path/Label items. */
export function hpBarImage(current: number, maximum: number, ratio: number) {
  const height = 1000;
  const width = Math.max(1200, Math.round(height * Math.max(1.2, ratio)));
  const fraction = maximum > 0 ? Math.max(0, Math.min(1, current / maximum)) : 0;
  const strokeW = 46;
  const halfStroke = strokeW / 2;
  const rx = 260;
  const innerX = strokeW;
  const innerY = strokeW;
  const innerW = width - strokeW * 2;
  const innerH = height - strokeW * 2;
  const innerRx = Math.max(120, rx - strokeW * 0.7);
  const fillW = Math.round(innerW * fraction);
  const label = `${current} / ${maximum}`;
  const escaped = escapeXml(label);
  const fontSize = fitFontSize(label, innerW * 0.86, 620, 0.56);
  const fillMarkup = fillW > 0
    ? `<rect x="${innerX}" y="${innerY}" width="${fillW}" height="${innerH}" fill="#d94b4b" fill-opacity="0.96"/>`
      + `<rect x="${innerX}" y="${innerY}" width="${fillW}" height="${Math.round(innerH * 0.38)}" fill="#f07171" fill-opacity="0.28"/>`
    : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<defs><clipPath id="hp-clip"><rect x="${innerX}" y="${innerY}" width="${innerW}" height="${innerH}" rx="${innerRx}" ry="${innerRx}"/></clipPath></defs>`
    + `<rect x="${halfStroke}" y="${halfStroke}" width="${width - strokeW}" height="${height - strokeW}" rx="${rx}" ry="${rx}" fill="#18181b" fill-opacity="0.90" stroke="#f1f5f9" stroke-opacity="0.34" stroke-width="${strokeW}"/>`
    + `<g clip-path="url(#hp-clip)">${fillMarkup}</g>`
    + `<text x="${width / 2}" y="${height / 2 + 12}" text-anchor="middle" dominant-baseline="central" font-family="Roboto,Arial,sans-serif" font-weight="800" font-size="${fontSize}" fill="#ffffff" stroke="#09090b" stroke-width="110" stroke-linejoin="round" paint-order="stroke fill">${escaped}</text>`
    + `</svg>`;
  return { url: toSvgDataUrl(svg), width, height };
}

/** Pure SVG helper kept for preview/export; live Owlbear canvas uses native Path/Label items. */
export function statBadgeImage(
  value: string,
  color: string,
  ratio: number,
  variant: StatBadgeVariant = "default"
) {
  const height = 1000;
  const width = Math.max(900, Math.round(height * Math.max(0.9, ratio)));
  const fill = safeColor(color);
  const displayValue = formatStatBadgeText(value, variant);
  const escaped = escapeXml(displayValue);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<ellipse cx="${width / 2}" cy="500" rx="${width / 2}" ry="500" fill="${fill}" fill-opacity="0.92"/>`
    + `<text x="${width / 2}" y="500" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-weight="bold" font-size="460" fill="#ffffff">${escaped}</text>`
    + `</svg>`;
  return { url: toSvgDataUrl(svg), width, height };
}
