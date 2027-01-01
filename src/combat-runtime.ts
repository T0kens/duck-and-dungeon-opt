import OBR from "@owlbear-rodeo/sdk";
import { isDeathSaves } from "./death-saves.ts";
import {
  COMBAT_SCENE_ID_KEY,
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_NUMBERS_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  PLAYER_AC_DATA_KEY,
  PLAYER_HEIGHT_DATA_KEY,
  PLAYER_COMBAT_STATS_DATA_KEY,
  PLAYER_COMBAT_STATS_EDIT_KEY
} from "./constants";
import {
  getBrowserLocalStorage,
  getCombatStatsStoragePrefix,
  readCombatStats,
  mergeLegacyCombatStats,
  copyCombatStatsForItems,
  COMBAT_STATS_TOKEN_ID_KEY,
  writeCombatStats,
  type CombatStatsScope,
  type StorageLike,
  type CombatStats
} from "./combat-stats";

export async function ensureCombatSceneId(): Promise<string> {
  const metadata = await OBR.scene.getMetadata();
  const existing = metadata[COMBAT_SCENE_ID_KEY];
  if (typeof existing === "string" && existing.trim()) return existing;
  if (await OBR.player.getRole() !== "GM") {
    throw new Error("The GM must initialize Combat HP for this scene first.");
  }
  const sceneId = crypto.randomUUID();
  await OBR.scene.setMetadata({ [COMBAT_SCENE_ID_KEY]: sceneId });
  return sceneId;
}

export async function getCombatStatsScope(tokenId: string): Promise<CombatStatsScope> {
  if (!OBR.room.id) throw new Error("Owlbear room is not ready.");
  const sceneId = await ensureCombatSceneId();
  return { roomId: OBR.room.id, sceneId, tokenId };
}

export async function getTokenHpBarSetting(tokenId: string): Promise<boolean> {
  const [token] = await OBR.scene.items.getItems([tokenId]);
  const value = token?.metadata?.[PLAYER_HP_BAR_VISIBILITY_KEY];
  return typeof value === "boolean" ? value : true;
}

export async function getTokenHpNumbersSetting(tokenId: string): Promise<boolean> {
  const [token] = await OBR.scene.items.getItems([tokenId]);
  const value = token?.metadata?.[PLAYER_HP_NUMBERS_VISIBILITY_KEY];
  return typeof value === "boolean" ? value : true;
}

export async function setTokenHpBarSetting(tokenId: string, show: boolean): Promise<void> {
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change HP visibility.");
  await OBR.scene.items.updateItems([tokenId], drafts => {
    for (const draft of drafts) {
      draft.metadata ??= {};
      draft.metadata[PLAYER_HP_BAR_VISIBILITY_KEY] = show;
    }
  });
}

export async function setTokenHpNumbersSetting(tokenId: string, show: boolean): Promise<void> {
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change HP numbers visibility.");
  await OBR.scene.items.updateItems([tokenId], drafts => {
    for (const draft of drafts) {
      draft.metadata ??= {};
      draft.metadata[PLAYER_HP_NUMBERS_VISIBILITY_KEY] = show;
    }
  });
}

export async function getPlayerHpBarSetting(): Promise<boolean | null> {
  const metadata = await OBR.scene.getMetadata();
  const value = metadata[PLAYER_HP_BAR_VISIBILITY_KEY];
  return typeof value === "boolean" ? value : null;
}

export async function getPlayerCombatStatsEditSetting(): Promise<boolean> {
  const metadata = await OBR.scene.getMetadata();
  const value = metadata[PLAYER_COMBAT_STATS_EDIT_KEY];
  return typeof value === "boolean" ? value : true;
}

export async function setPlayerCombatStatsEditSetting(allow: boolean): Promise<void> {
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change player edit permission.");
  await OBR.scene.setMetadata({ [PLAYER_COMBAT_STATS_EDIT_KEY]: allow });
}

export async function getSharedCombatStatsMap(metadataSnapshot?: Record<string, unknown>): Promise<Record<string, CombatStats>> {
  const metadata = metadataSnapshot ?? await OBR.scene.getMetadata();
  const raw = metadata[PLAYER_COMBAT_STATS_DATA_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, CombatStats> = {};
  for (const [tokenId, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const candidate = value as CombatStats;
    const validHp = candidate.hp === null || (
      !!candidate.hp && Number.isFinite(candidate.hp.current) && candidate.hp.current >= 0 &&
      Number.isFinite(candidate.hp.maximum) && candidate.hp.maximum > 0 &&
      Number.isFinite(candidate.hp.temporary) && candidate.hp.temporary >= 0
    );
    const validAc = candidate.ac === null || (typeof candidate.ac === "number" && Number.isFinite(candidate.ac) && candidate.ac >= 0);
    const validHeight = candidate.height === undefined || candidate.height === null || (typeof candidate.height === "number" && Number.isFinite(candidate.height));
    if (validHp && validAc && validHeight && (candidate.deathSaves === undefined || isDeathSaves(candidate.deathSaves))) result[tokenId] = candidate;
  }
  return result;
}

export async function saveSharedCombatStats(tokenId: string, stats: CombatStats): Promise<void> {
  const role = await OBR.player.getRole();
  if (role !== "GM" && !(await getPlayerCombatStatsEditSetting())) {
    throw new Error("The GM has disabled player editing.");
  }
  const allStats = await getSharedCombatStatsMap();
  allStats[tokenId] = stats;
  await OBR.scene.setMetadata({ [PLAYER_COMBAT_STATS_DATA_KEY]: allStats });
  if (role === "GM") {
    const scope = await getCombatStatsScope(tokenId);
    writeCombatStats(getBrowserLocalStorage(), scope, stats);
  }
  await publishPlayerHpBarForToken(tokenId);
}

export function buildGmCombatStatsMap(
  storage: StorageLike,
  scope: Omit<CombatStatsScope, "tokenId">
): Record<string, CombatStats> {
  const prefix = getCombatStatsStoragePrefix(scope);
  const result: Record<string, CombatStats> = {};
  const browserStorage = storage as StorageLike & { length?: number; key?: (index: number) => string | null };
  if (typeof browserStorage.length !== "number" || typeof browserStorage.key !== "function") return result;
  for (let index = 0; index < browserStorage.length; index++) {
    const key = browserStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const tokenId = decodeURIComponent(key.slice(prefix.length));
    const stats = readCombatStats(storage, { ...scope, tokenId });
    if (stats && (stats.hp || stats.ac !== null || (stats.height !== undefined && stats.height !== null))) result[tokenId] = stats;
  }
  return result;
}

export async function migrateGmLocalCombatStatsToShared(): Promise<void> {
  if (await OBR.player.getRole() !== "GM") return;
  const sceneId = await ensureCombatSceneId();
  const scope = { roomId: OBR.room.id, sceneId };
  const localStats = buildGmCombatStatsMap(getBrowserLocalStorage(), scope);
  const metadata = await OBR.scene.getMetadata();
  const sharedStats = await getSharedCombatStatsMap(metadata);
  let changed = false;
  for (const [tokenId, stats] of Object.entries(localStats)) {
    if (sharedStats[tokenId] === undefined) {
      sharedStats[tokenId] = stats;
      changed = true;
    }
  }
  const recovered = mergeLegacyCombatStats(sharedStats, metadata[PLAYER_HP_BAR_DATA_KEY],
    metadata[PLAYER_AC_DATA_KEY], metadata[PLAYER_HEIGHT_DATA_KEY]);
  if (Object.keys(recovered).length !== Object.keys(sharedStats).length) changed = true;
  if (changed) await OBR.scene.setMetadata({ [PLAYER_COMBAT_STATS_DATA_KEY]: recovered });
  const visibility = metadata[PLAYER_HP_BAR_VISIBILITY_KEY];
  await setPlayerHpBarSetting(typeof visibility === "boolean" ? visibility : true);
}

let statsCopyWork = Promise.resolve();
export function syncCombatStatCopies(): Promise<void> {
  const task = statsCopyWork.catch(() => undefined).then(async () => {
    if (await OBR.player.getRole() !== "GM") return;
    const [metadata, items] = await Promise.all([OBR.scene.getMetadata(), OBR.scene.items.getItems()]);
    let stats = await getSharedCombatStatsMap(metadata);
    const copied = copyCombatStatsForItems(stats, items);
    if (copied !== stats) {
      await OBR.scene.setMetadata({ [PLAYER_COMBAT_STATS_DATA_KEY]: copied });
      stats = copied;
      const visibility = metadata[PLAYER_HP_BAR_VISIBILITY_KEY];
      await setPlayerHpBarSetting(typeof visibility === "boolean" ? visibility : true);
    }
    const unstamped = items.filter(item => stats[item.id] &&
      item.metadata?.[COMBAT_STATS_TOKEN_ID_KEY] !== item.id);
    if (unstamped.length) {
      await OBR.scene.items.updateItems(unstamped.map(item => item.id), drafts => {
        for (const draft of drafts) {
          draft.metadata ??= {};
          draft.metadata[COMBAT_STATS_TOKEN_ID_KEY] = draft.id;
        }
      });
    }
  });
  statsCopyWork = task;
  return task;
}

export async function publishPlayerHpBarForToken(tokenId: string): Promise<void> {
  const enabled = await getPlayerHpBarSetting();
  const metadata = await OBR.scene.getMetadata();
  const statsMap = await getSharedCombatStatsMap();
  const stats = statsMap[tokenId];
  const hpMap: Record<string, { current: number; maximum: number; temporary: number }> = metadata[PLAYER_HP_BAR_DATA_KEY]
    && typeof metadata[PLAYER_HP_BAR_DATA_KEY] === "object"
    ? { ...(metadata[PLAYER_HP_BAR_DATA_KEY] as Record<string, { current: number; maximum: number; temporary: number }>) }
    : {};
  const hp = enabled && stats?.hp ? { ...stats.hp } : null;
  if (hp === null) delete hpMap[tokenId];
  else hpMap[tokenId] = hp;

  const acMap: Record<string, number> = metadata[PLAYER_AC_DATA_KEY]
    && typeof metadata[PLAYER_AC_DATA_KEY] === "object"
    ? { ...(metadata[PLAYER_AC_DATA_KEY] as Record<string, number>) }
    : {};
  if (stats?.ac !== null && stats?.ac !== undefined && Number.isFinite(stats.ac) && stats.ac >= 0) acMap[tokenId] = stats.ac;
  else delete acMap[tokenId];
  const heightMap: Record<string, number> = metadata[PLAYER_HEIGHT_DATA_KEY]
    && typeof metadata[PLAYER_HEIGHT_DATA_KEY] === "object"
    ? { ...(metadata[PLAYER_HEIGHT_DATA_KEY] as Record<string, number>) }
    : {};
  if (stats?.height !== null && stats?.height !== undefined && Number.isFinite(stats.height) && stats.height !== 0) heightMap[tokenId] = stats.height;
  else delete heightMap[tokenId];
  await OBR.scene.setMetadata({ [PLAYER_HP_BAR_DATA_KEY]: hpMap, [PLAYER_AC_DATA_KEY]: acMap, [PLAYER_HEIGHT_DATA_KEY]: heightMap });
}

export async function setPlayerHpBarSetting(show: boolean): Promise<void> {
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change HP visibility.");
  const statsMap = await getSharedCombatStatsMap();
  const playerHpBars: Record<string, { current: number; maximum: number; temporary: number }> = {};
  const playerAcValues: Record<string, number> = {};
  const playerHeightValues: Record<string, number> = {};
  for (const [tokenId, stats] of Object.entries(statsMap)) {
    if (show && stats.hp) playerHpBars[tokenId] = { ...stats.hp };
    if (stats.ac !== null) playerAcValues[tokenId] = stats.ac;
    if (stats.height !== undefined && stats.height !== null && Number.isFinite(stats.height) && stats.height !== 0) playerHeightValues[tokenId] = stats.height;
  }
  await OBR.scene.setMetadata({
    [PLAYER_HP_BAR_VISIBILITY_KEY]: show,
    [PLAYER_HP_BAR_DATA_KEY]: playerHpBars,
    [PLAYER_AC_DATA_KEY]: playerAcValues,
    [PLAYER_HEIGHT_DATA_KEY]: playerHeightValues
  });
}
