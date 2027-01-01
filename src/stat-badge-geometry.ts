export const TOKEN_HP_LABEL_HEIGHT_RATIO = 0.17;
export const TOKEN_HP_BOTTOM_INSET_RATIO = 0.02;
export const TOKEN_HP_NUMBER_SIZE_RATIO = 0.1224;
export const TOKEN_STAT_BADGE_SIZE_RATIO = 0.175;
export const TOKEN_BADGE_TO_HP_GAP_RATIO = 0.04;
export const TOKEN_BADGE_GAP_RATIO = 0.09;

/** One grid cell at the token's scale, independent of image aspect ratio. */
export function hpLabelUnit(sceneDpi: number, scaleX: number, scaleY: number): number {
  return sceneDpi * Math.sqrt(Math.abs(scaleX * scaleY));
}

/** Proportional sizing unit derived from actual rendered token dimensions (supports native 2x2/3x3 assets). */
export function tokenStatUnit(tokenWidth: number, tokenHeight: number): number {
  return Math.min(tokenWidth, tokenHeight);
}

export function hpLabelWidth(unit: number, tokenWidth: number): number {
  return Math.min(unit * 0.92, tokenWidth * 0.94);
}

/** Fit a single line even on narrow, non-square tokens. */
export function hpNumberFontSize(labelWidth: number, tokenHeight: number, text: string): number {
  return 0.675 * Math.min(tokenHeight * TOKEN_HP_NUMBER_SIZE_RATIO, labelWidth / (text.length * 0.65 + 0.5));
}

/** Compute balanced badge widths for shield (ac), +value pill (thp), and unit pill (height). */
export function statBadgeWidth(key: string, value: string, diameter: number): number {
  const digits = (value.match(/\d/g) ?? []).length;
  const hasDecimal = value.includes(".");
  if (key === "ac") {
    return diameter * (1 + Math.max(0, digits - 2) * 0.24);
  }
  if (key === "thp") {
    const extra = Math.max(0, digits - 2) * 0.26 + (hasDecimal ? 0.14 : 0);
    return diameter * (1.18 + extra);
  }
  if (key === "height") {
    const hasMinus = value.includes("-");
    const extra = Math.max(0, digits - 2) * 0.30 + (hasDecimal ? 0.16 : 0) + (hasMinus ? 0.22 : 0);
    return diameter * (1.24 + extra);
  }
  return diameter * (1 + Math.max(0, digits - 2) * 0.22);
}

/** Recover the unrotated geometric center of an image token accounting for grid.offset. */
export function imageTokenUnrotatedCenter(
  position: { x: number; y: number },
  imageWidth: number,
  imageHeight: number,
  imageDpi: number,
  gridOffset: { x: number; y: number } | undefined,
  sceneDpi: number,
  scale: { x: number; y: number }
): { x: number; y: number } {
  const offsetX = gridOffset && Number.isFinite(gridOffset.x) ? gridOffset.x : imageWidth / 2;
  const offsetY = gridOffset && Number.isFinite(gridOffset.y) ? gridOffset.y : imageHeight / 2;
  const unitPerPx = sceneDpi / imageDpi;
  return {
    x: position.x + (imageWidth / 2 - offsetX) * unitPerPx * scale.x,
    y: position.y + (imageHeight / 2 - offsetY) * unitPerPx * scale.y
  };
}
