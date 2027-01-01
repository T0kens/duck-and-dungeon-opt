import type { Item } from "@owlbear-rodeo/sdk";

/**
 * Owlbear image tokens store their editable canvas label in text.plainText.
 * Prefer that label over the image/file name, then fall back to Item.name.
 */
export function getTokenDisplayName(item: Item | undefined, fallback = "Unknown Character"): string {
  if (!item) return fallback;
  const textContent = (item as Item & { text?: { plainText?: string } }).text;
  const canvasLabel = textContent?.plainText?.trim();
  if (canvasLabel) return canvasLabel;
  return item.name?.trim() || fallback;
}
