import {
  statBadgeWidth,
  hpLabelUnit,
  hpLabelWidth,
  imageTokenUnrotatedCenter,
  TOKEN_HP_LABEL_HEIGHT_RATIO,
  TOKEN_HP_BOTTOM_INSET_RATIO,
  TOKEN_STAT_BADGE_SIZE_RATIO,
  TOKEN_BADGE_TO_HP_GAP_RATIO,
  TOKEN_BADGE_GAP_RATIO
} from "./stat-badge-geometry";
import {
  formatStatBadgeText,
  hpFillCommands,
  roundedRectCommands,
  shieldCommands,
  type StatBadgeVariant
} from "./stat-badge-image";
import { needsUpdate, toPlainData } from "./overlay-item-comparison";
import {
  applyLocalDiff,
  getCachedDpi,
  getCachedLocalItems,
  getCachedMetadata,
  getCachedRole
} from "./scene-cache";
import OBR, { buildLabel, buildPath } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label, Path, PathCommand } from "@owlbear-rodeo/sdk";
import {
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_NUMBERS_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  PLAYER_AC_DATA_KEY,
  PLAYER_HEIGHT_DATA_KEY
} from "./constants";
import { getSharedCombatStatsMap } from "./combat-runtime";
import { mergeLegacyCombatStats } from "./combat-stats";

const PREFIX = "duck-and-dungeon-opt-stat-bubble-";
const COLORS = {
  track: "#18181b",
  trackBorder: "#e2e8f0",
  hpFill: "#d94b4b",
  temp: "#059669",
  tempBorder: "#d1fae5",
  ac: "#1d4ed8",
  acBorder: "#dbeafe",
  height: "#334155",
  heightBorder: "#e2e8f0",
  text: "#ffffff"
};

const displayId = (tokenId: string, key: string) => `${PREFIX}${key}-${tokenId}`;

function makeVectorPath(
  id: string,
  name: string,
  center: { x: number; y: number },
  commands: PathCommand[],
  fillColor: string,
  fillOpacity: number,
  strokeColor: string,
  strokeOpacity: number,
  strokeWidth: number,
  zIndex: number
): Path {
  return buildPath()
    .id(id).name(name).position(center).rotation(0).scale({ x: 1, y: 1 })
    .layer("POINTER").zIndex(zIndex).locked(true).visible(true)
    .disableHit(true).disableAutoZIndex(true)
    .commands(commands).fillRule("nonzero")
    .fillColor(fillColor).fillOpacity(fillOpacity)
    .strokeColor(strokeColor).strokeOpacity(strokeOpacity).strokeWidth(strokeWidth)
    .strokeDash([]).build();
}

function makeOverlayText(
  id: string,
  name: string,
  center: { x: number; y: number },
  width: number,
  height: number,
  text: string,
  fontSize: number,
  zIndex: number
): Label {
  // Owlbear Label items anchor at bottom-center; shift by +height/2 to center at `center.y`.
  return buildLabel()
    .id(id).name(name).position({ x: center.x, y: center.y + height / 2 })
    .rotation(0).scale({ x: 1, y: 1 })
    .layer("POINTER").zIndex(zIndex).locked(true).visible(true)
    .disableHit(true).disableAutoZIndex(true)
    .plainText(text).width(width).height(height).padding(0)
    .fontFamily("Roboto").fontSize(fontSize).fontWeight(800).lineHeight(1)
    .textAlign("CENTER").textAlignVertical("MIDDLE")
    .fillColor(COLORS.text).fillOpacity(1)
    .backgroundOpacity(0).strokeOpacity(0).strokeWidth(0)
    .pointerWidth(0).pointerHeight(0).minViewScale(1).maxViewScale(1).build();
}

async function renderHpBars(sceneItemsSnapshot?: Item[]): Promise<void> {
  const [metadata, role, local, sceneDpi] = await Promise.all([
    getCachedMetadata(),
    getCachedRole(),
    getCachedLocalItems(),
    getCachedDpi()
  ]);

  const sharedStats = await getSharedCombatStatsMap(metadata);
  const allStats = mergeLegacyCombatStats(
    sharedStats,
    metadata[PLAYER_HP_BAR_DATA_KEY],
    metadata[PLAYER_AC_DATA_KEY],
    metadata[PLAYER_HEIGHT_DATA_KEY]
  );

  const tokenIds = Object.keys(allStats);
  const existing = new Map(local.filter(item => item.id.startsWith(PREFIX)).map(item => [item.id, item]));

  if (!tokenIds.length) {
    if (existing.size) await applyLocalDiff(existing, new Set(), new Set(), [], []);
    return;
  }

  const tokenIdSet = new Set(tokenIds);
  const tokens = sceneItemsSnapshot
    ? sceneItemsSnapshot.filter(item => tokenIdSet.has(item.id))
    : toPlainData(await OBR.scene.items.getItems(tokenIds));
  const tokenById = new Map(tokens.map(token => [token.id, token]));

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

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT" || token.type !== "IMAGE") continue;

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

    const stats = allStats[tokenId];
    const tokenShowHpBar = role === "GM" || token.metadata?.[PLAYER_HP_BAR_VISIBILITY_KEY] !== false;
    const hp = tokenShowHpBar ? stats?.hp ?? undefined : undefined;
    const acValue = stats?.ac ?? null;
    const hasAc = acValue !== null && Number.isFinite(acValue) && acValue >= 0;
    const heightValue = stats?.height ?? null;
    const hasHeight = typeof heightValue === "number" && Number.isFinite(heightValue) && heightValue !== 0;
    if (!hp && !hasAc && !hasHeight) continue;

    const center = imageTokenUnrotatedCenter(
      token.position, image.image.width, image.image.height, image.grid.dpi, image.grid.offset, sceneDpi, token.scale
    );
    const halfHeight = tokenHeight / 2;
    const unit = hpLabelUnit(sceneDpi, token.scale.x, token.scale.y);
    const barWidth = hpLabelWidth(unit, tokenWidth);
    const barHeight = unit * TOKEN_HP_LABEL_HEIGHT_RATIO;
    const hpBottomInset = Math.min(unit * TOKEN_HP_BOTTOM_INSET_RATIO, tokenHeight * 0.03);
    const hpBarTopY = halfHeight - hpBottomInset - barHeight;
    const badgeToBarGap = unit * TOKEN_BADGE_TO_HP_GAP_RATIO;

    const scheduleAttached = (item: Item) => schedule({
      ...item, attachedTo: tokenId, disableAttachmentBehavior: ["ROTATION"], disableHit: true, locked: true
    });

    if (hp) {
      const hpCenter = { x: center.x, y: center.y + halfHeight - hpBottomInset - barHeight / 2 };
      scheduleAttached(makeVectorPath(
        displayId(tokenId, "hp-label"), "Combat HP Track", hpCenter,
        roundedRectCommands(barWidth, barHeight, barHeight * 0.30),
        COLORS.track, 0.90, COLORS.trackBorder, 0.38, Math.max(0.8, barHeight * 0.055), token.zIndex + 30
      ));

      const fillPad = Math.max(1, barHeight * 0.12);
      const fillCommands = hpFillCommands(
        Math.max(0, barWidth - fillPad * 2), Math.max(1, barHeight - fillPad * 2), hp.current, hp.maximum
      );
      if (fillCommands) {
        scheduleAttached(makeVectorPath(
          displayId(tokenId, "hp-fill"), "Combat HP Fill", hpCenter, fillCommands,
          COLORS.hpFill, 0.96, COLORS.hpFill, 0, 0, token.zIndex + 31
        ));
      }

      if (role === "GM" || token.metadata?.[PLAYER_HP_NUMBERS_VISIBILITY_KEY] !== false) {
        const hpText = `${hp.current} / ${hp.maximum}`;
        const hpFontSize = Math.min(barHeight * 0.62, barWidth / (hpText.length * 0.56 + 0.6));
        scheduleAttached(makeOverlayText(
          displayId(tokenId, "hp-number"), "Combat HP Number", hpCenter, barWidth, barHeight, hpText, hpFontSize, token.zIndex + 32
        ));
      }
    }

    const indicators: Array<{ key: Exclude<StatBadgeVariant, "default">; color: string; borderColor: string; value: string }> = [];
    if (hasHeight) indicators.push({ key: "height", color: COLORS.height, borderColor: COLORS.heightBorder, value: `${heightValue}′` });
    if ((hp?.temporary ?? 0) > 0) indicators.push({ key: "thp", color: COLORS.temp, borderColor: COLORS.tempBorder, value: String(hp!.temporary) });
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, borderColor: COLORS.acBorder, value: String(acValue) });

    if (indicators.length) {
      const preferredSize = unit * TOKEN_STAT_BADGE_SIZE_RATIO;
      const preferredWidths = indicators.map(ind => statBadgeWidth(ind.key, ind.value, preferredSize));
      const preferredGap = preferredSize * TOKEN_BADGE_GAP_RATIO;
      const fit = Math.min(1, barWidth / (preferredWidths.reduce((s, w) => s + w, 0) + (indicators.length - 1) * preferredGap));
      const badgeSize = preferredSize * fit;
      const badgeGap = preferredGap * fit;
      const widths = preferredWidths.map(w => w * fit);
      let nextLeft = barWidth / 2 - (widths.reduce((s, w) => s + w, 0) + (indicators.length - 1) * badgeGap);
      const badgeLocalY = hp ? hpBarTopY - badgeToBarGap - badgeSize / 2 : halfHeight - hpBottomInset - badgeSize / 2;

      indicators.forEach((ind, index) => {
        const width = widths[index];
        const position = { x: center.x + nextLeft + width / 2, y: center.y + badgeLocalY };
        nextLeft += width + badgeGap;
        scheduleAttached(makeVectorPath(
          displayId(tokenId, ind.key), "Combat Stat Badge", position,
          ind.key === "ac" ? shieldCommands(width, badgeSize) : roundedRectCommands(width, badgeSize, badgeSize / 2),
          ind.color, 0.95, ind.borderColor, 0.88, Math.max(0.8, badgeSize * 0.06), token.zIndex + 33
        ));

        const text = formatStatBadgeText(ind.value, ind.key);
        const fontSize = Math.min(badgeSize * (ind.key === "ac" ? 0.50 : 0.48), width / (text.length * 0.58 + 0.45));
        const textCenter = {
          x: position.x + (ind.key === "height" && text.endsWith("′") ? badgeSize * 0.025 : 0),
          y: position.y + (ind.key === "ac" ? -badgeSize * 0.04 : 0)
        };
        scheduleAttached(makeOverlayText(
          displayId(tokenId, `${ind.key}-text`), "Combat Stat Value", textCenter, width, badgeSize, text, fontSize, token.zIndex + 34
        ));
      });
    }
  }

  await applyLocalDiff(existing, wanted, replacements, updates, additions);
}

let renderInFlight: Promise<void> | null = null;
let renderRequested = false;
let pendingSnapshot: Item[] | undefined;

export function syncPlayerHpBars(sceneItemsSnapshot?: Item[]): Promise<void> {
  renderRequested = true;
  if (sceneItemsSnapshot) pendingSnapshot = sceneItemsSnapshot;
  if (!renderInFlight) {
    renderInFlight = (async () => {
      while (renderRequested) {
        renderRequested = false;
        const latest = pendingSnapshot;
        pendingSnapshot = undefined;
        await renderHpBars(latest);
      }
    })()
      .catch(error => console.warn("Could not synchronize combat stat displays", error))
      .finally(() => {
        renderInFlight = null;
        if (renderRequested) void syncPlayerHpBars();
      });
  }
  return renderInFlight;
}
