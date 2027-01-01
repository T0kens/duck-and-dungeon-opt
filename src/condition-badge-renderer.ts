import OBR, { buildLabel } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label } from "@owlbear-rodeo/sdk";
import {
  CONDITIONS_KEY,
  CUSTOM_CONDITIONS_KEY,
  STANDARD_CONDITION_COLORS_KEY,
  STANDARD_CONDITION_ICONS_KEY,
  type PlayerCondition
} from "./constants";
import { normalizeCondition } from "./condition-defaults";
import {
  computeConditionBadgeLayout,
  isConditionDisplayEnabled,
  visibleConditionMarkers
} from "./condition-badge-layout";
import { imageTokenUnrotatedCenter } from "./stat-badge-geometry";
import { needsUpdate, toPlainData } from "./overlay-item-comparison";
import {
  applyLocalDiff,
  getCachedDpi,
  getCachedLocalItems,
  getCachedMetadata
} from "./scene-cache";

const PREFIX = "duck-and-dungeon-opt-condition-local-";
const markerId = (tokenId: string, conditionId: string) => `${PREFIX}${tokenId}-${conditionId}`;

function makeConditionLabel(
  id: string,
  name: string,
  center: { x: number; y: number },
  width: number,
  height: number,
  symbol: string,
  color: string,
  isEmoji: boolean,
  zIndex: number
): Label {
  const fontSize = isEmoji
    ? height * 0.84
    : Math.min(height * 0.72, width / Math.max(1, symbol.length * 0.62 + 0.25));

  return buildLabel()
    .id(id).name(`${name} Condition Marker`).position({ x: center.x, y: center.y + height / 2 })
    .rotation(0).scale({ x: 1, y: 1 }).layer("POINTER").zIndex(zIndex)
    .locked(true).visible(true).disableHit(true).disableAutoZIndex(true)
    .plainText(symbol).width(width).height(height).padding(0)
    .fontFamily(isEmoji ? "Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, Roboto" : "Roboto")
    .fontSize(fontSize).fontWeight(isEmoji ? 400 : 850).lineHeight(1)
    .textAlign("CENTER").textAlignVertical("MIDDLE")
    .fillColor(isEmoji ? "#ffffff" : color).fillOpacity(1)
    .strokeColor("#0f172a").strokeOpacity(isEmoji ? 0 : 0.92).strokeWidth(isEmoji ? 0 : Math.max(0.6, fontSize * 0.06))
    .backgroundOpacity(0).pointerWidth(0).pointerHeight(0).minViewScale(1).maxViewScale(1).build();
}

async function renderConditionBadges(sceneItemsSnapshot?: Item[]): Promise<void> {
  const [metadata, local, sceneDpi] = await Promise.all([
    getCachedMetadata(),
    getCachedLocalItems(),
    getCachedDpi()
  ]);
  const items = sceneItemsSnapshot ?? toPlainData(await OBR.scene.items.getItems());

  const customRaw = metadata[CUSTOM_CONDITIONS_KEY];
  const custom: PlayerCondition[] = Array.isArray(customRaw) ? customRaw as PlayerCondition[] : [];
  const colorsRaw = metadata[STANDARD_CONDITION_COLORS_KEY];
  const standardColors: Record<string, string> = colorsRaw && typeof colorsRaw === "object" ? colorsRaw as Record<string, string> : {};
  const iconsRaw = metadata[STANDARD_CONDITION_ICONS_KEY];
  const standardIcons: Record<string, string> = iconsRaw && typeof iconsRaw === "object" ? iconsRaw as Record<string, string> : {};

  const existing = new Map(local.filter(item => item.id.startsWith(PREFIX)).map(item => [item.id, item]));
  const wanted = new Set<string>();
  const additions: Item[] = [];
  const updates: Array<{ old: Item; next: Item }> = [];
  const replacements = new Set<string>();

  const schedule = (next: Item): void => {
    wanted.add(next.id);
    const oldItem = existing.get(next.id);
    if (!oldItem) { additions.push(next); return; }
    if (oldItem.type !== next.type) { replacements.add(next.id); additions.push(next); return; }
    if (needsUpdate(oldItem, next)) updates.push({ old: oldItem, next });
  };

  for (const token of items) {
    if (token.layer === "ATTACHMENT" || token.type !== "IMAGE") continue;
    if (!isConditionDisplayEnabled(token.metadata)) continue;
    const rawConditions = token.metadata?.[CONDITIONS_KEY];
    if (!Array.isArray(rawConditions) || rawConditions.length === 0) continue;

    const image = token as Image;
    if (
      !Number.isFinite(image.image.width) || image.image.width <= 0 ||
      !Number.isFinite(image.image.height) || image.image.height <= 0 ||
      !Number.isFinite(image.grid.dpi) || image.grid.dpi <= 0 ||
      !Number.isFinite(sceneDpi) || sceneDpi <= 0 ||
      !Number.isFinite(token.scale.x) || !Number.isFinite(token.scale.y)
    ) continue;

    const tokenWidth = image.image.width / image.grid.dpi * sceneDpi * Math.abs(token.scale.x);
    const tokenHeight = image.image.height / image.grid.dpi * sceneDpi * Math.abs(token.scale.y);
    if (!Number.isFinite(tokenWidth) || !Number.isFinite(tokenHeight) || tokenWidth <= 0 || tokenHeight <= 0) continue;

    const normalized = (rawConditions as PlayerCondition[])
      .filter(entry => entry && typeof entry === "object" && typeof entry.id === "string")
      .map(entry => normalizeCondition(entry, custom, standardColors, standardIcons));
    const markers = visibleConditionMarkers(normalized);
    if (!markers.length) continue;

    const center = imageTokenUnrotatedCenter(
      token.position, image.image.width, image.image.height, image.grid.dpi, image.grid.offset, sceneDpi, token.scale
    );
    const slots = computeConditionBadgeLayout(center, tokenWidth, tokenHeight, sceneDpi, token.scale, markers.length);

    markers.forEach((marker, index) => {
      const slot = slots[index];
      const width = marker.isEmoji ? slot.size : Math.max(slot.size, slot.size * (0.65 + marker.symbol.length * 0.34));
      schedule({
        ...makeConditionLabel(
          markerId(token.id, marker.id), marker.name, { x: slot.x, y: slot.y }, width, slot.size,
          marker.symbol, marker.color, marker.isEmoji, token.zIndex + 35 + index
        ),
        attachedTo: token.id, disableAttachmentBehavior: ["ROTATION"], disableHit: true, locked: true
      });
    });
  }

  await applyLocalDiff(existing, wanted, replacements, updates, additions);
}

let renderInFlight: Promise<void> | null = null;
let renderRequested = false;
let pendingSnapshot: Item[] | undefined;

export function syncConditionBadges(sceneItemsSnapshot?: Item[]): Promise<void> {
  renderRequested = true;
  if (sceneItemsSnapshot) pendingSnapshot = sceneItemsSnapshot;
  if (!renderInFlight) {
    renderInFlight = (async () => {
      while (renderRequested) {
        renderRequested = false;
        const latest = pendingSnapshot;
        pendingSnapshot = undefined;
        await renderConditionBadges(latest);
      }
    })()
      .catch(error => console.warn("Could not synchronize condition badges", error))
      .finally(() => {
        renderInFlight = null;
        if (renderRequested) void syncConditionBadges();
      });
  }
  return renderInFlight;
}
