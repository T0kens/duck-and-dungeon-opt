import { CONDITION_DISPLAY_KEY, type PlayerCondition } from "./constants.ts";
import { tokenStatUnit } from "./stat-badge-geometry.ts";

export interface ConditionMarkerSlot {
  id: string;
  name: string;
  color: string;
  symbol: string;
  isOverflow: boolean;
  isEmoji: boolean;
}

export interface ConditionBadgeLayout {
  x: number;
  y: number;
  size: number;
}

/** Default to showing condition markers on tokens unless explicitly turned off. */
export function isConditionDisplayEnabled(metadata?: Record<string, unknown>): boolean {
  return metadata?.[CONDITION_DISPLAY_KEY] !== false;
}

/** Detect standard emojis/pictographs so native emoji rendering stays borderless. */
export function isLikelyEmoji(symbol: string): boolean {
  return /\p{Extended_Pictographic}/u.test(symbol);
}

/** Choose the display symbol for a condition, falling back to its initial letter. */
export function conditionBadgeSymbol(condition: Pick<PlayerCondition, "icon" | "name">): string {
  return condition.icon?.trim() || condition.name.trim().charAt(0).toUpperCase() || "?";
}

/** Show up to 3 conditions + "+N" overflow when more than 4 are active (max 4 slots). */
export function visibleConditionMarkers(active: PlayerCondition[]): ConditionMarkerSlot[] {
  const toSlot = (condition: PlayerCondition): ConditionMarkerSlot => {
    const symbol = conditionBadgeSymbol(condition);
    return {
      id: condition.id,
      name: condition.name,
      color: condition.color || "#f8fafc",
      symbol,
      isOverflow: false,
      isEmoji: isLikelyEmoji(symbol)
    };
  };

  if (active.length <= 4) {
    return active.map(toSlot);
  }
  return [
    ...active.slice(0, 3).map(toSlot),
    {
      id: "overflow",
      name: "More Conditions",
      color: "#f8fafc",
      symbol: `+${active.length - 3}`,
      isOverflow: true,
      isEmoji: false
    }
  ];
}

/** Left-to-right horizontal slots sitting cleanly above the token's top edge so artwork stays clear. */
export function computeConditionBadgeLayout(
  tokenCenter: { x: number; y: number },
  tokenWidth: number,
  tokenHeight: number,
  sceneDpi: number,
  scale: { x: number; y: number },
  count: number
): ConditionBadgeLayout[] {
  if (count <= 0) return [];
  const unit = tokenStatUnit(tokenWidth, tokenHeight);
  const preferredSize = unit * 0.21;
  const preferredGap = preferredSize * 0.14;
  const availableWidth = Math.max(1, tokenWidth);
  const preferredRowWidth = count * preferredSize + (count - 1) * preferredGap;
  const fit = Math.min(1, availableWidth / preferredRowWidth);
  const size = preferredSize * fit;
  const gap = preferredGap * fit;
  const topGap = Math.min(unit * 0.05, tokenHeight * 0.06);
  const startX = tokenCenter.x - tokenWidth / 2 + size / 2;
  const y = tokenCenter.y - tokenHeight / 2 - topGap - size / 2;

  return Array.from({ length: count }, (_, index) => ({
    x: startX + index * (size + gap),
    y,
    size
  }));
}
