import OBR from "@owlbear-rodeo/sdk";
import {
  CONDITIONS_KEY,
  CUSTOM_CONDITIONS_KEY,
  STANDARD_CONDITION_COLORS_KEY,
  STANDARD_CONDITION_ICONS_KEY,
  TURN_METADATA_KEY,
  COMBAT_SCENE_ID_KEY,
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_NUMBERS_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  PLAYER_AC_DATA_KEY,
  PLAYER_HEIGHT_DATA_KEY,
  PLAYER_COMBAT_STATS_DATA_KEY,
  isActiveTurn,
  isTurnCardEnabled,
  type PlayerCondition
} from "./constants";
import { normalizeCondition } from "./condition-defaults";
import { INITIATIVE_KEY, readInitiative } from "./initiative-model";
import { isDeathSaves, type DeathSaves } from "./death-saves";
import { getTokenDisplayName } from "./token-name";
import { readCombatStats, isCombatStats, mergeLegacyCombatStats, getPlayerHpBarPercent, type CombatStats } from "./combat-stats";
import "./overlay.css";

document.documentElement.classList.toggle("controls-only", new URLSearchParams(location.search).has("controls"));
const root = document.querySelector<HTMLElement>("#turn-overlay")!;
const turnContext = document.querySelector<HTMLElement>("#turn-context")!;
const image = document.querySelector<HTMLImageElement>("#character-image")!;
const name = document.querySelector<HTMLElement>("#character-name")!;
const conditions = document.querySelector<HTMLElement>("#turn-conditions")!;
const badges = document.querySelector<HTMLElement>("#combat-badges")!;
const hpPanel = document.querySelector<HTMLElement>("#combat-hp")!;
const hpValue = document.querySelector<HTMLElement>("#hp-value")!;
const hpFill = document.querySelector<HTMLElement>("#hp-fill")!;
const endButton = document.querySelector<HTMLButtonElement>("#end-turn")!;
const deathRow = document.querySelector<HTMLElement>("#death-row")!;
const OVERLAY_CHANNEL = "duck-and-dungeon-opt/turn-overlay";

let currentConditions: PlayerCondition[] = [];
let cachedCustomConditions: PlayerCondition[] = [];
let cachedStandardColors: Record<string, string> = {};
let cachedStandardIcons: Record<string, string> = {};
let conditionLayoutFrame = 0;

function syncConditionMetadata(metadata: Record<string, unknown>) {
  const rawCustom = metadata[CUSTOM_CONDITIONS_KEY];
  cachedCustomConditions = Array.isArray(rawCustom) ? rawCustom as PlayerCondition[] : [];
  const rawColors = metadata[STANDARD_CONDITION_COLORS_KEY];
  cachedStandardColors = rawColors && typeof rawColors === "object"
    ? rawColors as Record<string, string>
    : {};
  const rawIcons = metadata[STANDARD_CONDITION_ICONS_KEY];
  cachedStandardIcons = rawIcons && typeof rawIcons === "object"
    ? rawIcons as Record<string, string>
    : {};
}

function updateTurnContext(metadata: Record<string, unknown>, tokenId: string | null) {
  if (!tokenId) {
    turnContext.textContent = "";
    return;
  }
  const initiative = readInitiative(metadata[INITIATIVE_KEY]);
  if (!initiative.order.includes(tokenId)) {
    turnContext.textContent = initiative.round > 0 && initiative.order.length ? `R${initiative.round}` : "";
    return;
  }
  const value = initiative.values[tokenId];
  turnContext.textContent = Number.isFinite(value)
    ? `R${initiative.round} · Init ${value}`
    : `R${initiative.round}`;
}

function layoutConditions() {
  conditions.replaceChildren();
  if (!currentConditions.length) {
    conditions.classList.add("is-hidden");
    return;
  }
  conditions.classList.remove("is-hidden");
  const chips = currentConditions.map(condition => {
    const chip = document.createElement("span");
    chip.className = "turn-condition";
    chip.style.setProperty("--condition-color", condition.color || "#8b9bb0");
    const symbol = document.createElement("span");
    symbol.className = "turn-condition-icon";
    symbol.textContent = condition.icon || "✦";
    const label = document.createElement("span");
    label.className = "turn-condition-name";
    label.textContent = condition.name;
    chip.append(symbol, label);
    return chip;
  });
  conditions.append(...chips);
  if (!conditions.clientWidth) return;

  const rowCount = () => new Set(Array.from(conditions.children, child =>
    (child as HTMLElement).offsetTop)).size;
  if (rowCount() <= 1) return;

  const more = document.createElement("span");
  more.className = "turn-condition turn-condition-more";
  conditions.append(more);
  let visible = chips.length;
  const updateCount = () => {
    const hidden = currentConditions.length - visible;
    more.textContent = "+" + hidden;
    more.title = currentConditions.slice(visible).map(c => c.name).join(", ");
    more.setAttribute("aria-label", hidden + " more conditions");
  };
  while (visible > 0) {
    chips[--visible].remove();
    updateCount();
    if (rowCount() <= 1) break;
  }
}

function scheduleConditionLayout() {
  if (conditionLayoutFrame) return;
  conditionLayoutFrame = window.requestAnimationFrame(() => {
    conditionLayoutFrame = 0;
    layoutConditions();
  });
}

function renderConditions(value: unknown) {
  const raw = Array.isArray(value) ? value as PlayerCondition[] : [];
  currentConditions = raw
    .filter(entry => entry && typeof entry === "object" && typeof entry.id === "string")
    .map(entry => normalizeCondition(entry, cachedCustomConditions, cachedStandardColors, cachedStandardIcons));
  layoutConditions();
  if (currentConditions.length) scheduleConditionLayout();
}

// Match the host popover tightly to the visible card (including width when collapsed so
// invisible transparent areas never block map/toolbar taps on mobile).
let lastCardHeight = 0;
let lastCardWidth = 0;
let lastSentCollapsed: boolean | null = null;
let expanding = false;
let collapsing = false;
let collapseTimer = 0;
let expandFallbackTimer = 0;
let expandWaitFrame = 0;
let expandTargetWidth = 0;
function reportCardSize(force = false) {
  if (document.documentElement.classList.contains("controls-only") || expanding || collapsing) return;
  const hidden = root.classList.contains("is-hidden");
  const target = collapsed ? collapseButton : root;
  const rect = target.getBoundingClientRect();
  const height = hidden ? 1 : Math.ceil(collapsed ? rect.height + 6 : rect.height);
  const width = hidden ? 1 : Math.ceil(rect.width + (collapsed ? 8 : 0));
  if (height < 1) return;
  if (!force && height === lastCardHeight && width === lastCardWidth && collapsed === lastSentCollapsed) return;
  lastCardHeight = height;
  lastCardWidth = width;
  lastSentCollapsed = collapsed;
  void OBR.broadcast.sendMessage(OVERLAY_CHANNEL, { type: "SIZE", height, width, collapsed }, { destination: "LOCAL" });
}
new ResizeObserver(() => reportCardSize()).observe(root);

let lastConditionWidth = 0;
new ResizeObserver(() => {
  const width = conditions.clientWidth;
  if (width !== lastConditionWidth) {
    lastConditionWidth = width;
    scheduleConditionLayout();
  }
}).observe(conditions);

function clearCombatStats() {
  deathRow.replaceChildren();
  deathRow.classList.add("is-hidden");
  badges.replaceChildren();
  badges.classList.add("is-hidden");
  hpPanel.classList.add("is-hidden");
  hpValue.textContent = "";
  hpFill.style.width = "0%";
}

function addBadge(label: string, kind: string) {
  const badge = document.createElement("span");
  badge.className = "combat-badge " + kind;
  badge.textContent = label;
  badges.append(badge);
  badges.classList.remove("is-hidden");
}

function addDeathBadge(saves?: DeathSaves) {
  const valid = isDeathSaves(saves) ? saves : { successes: 0, failures: 0 };
  const state = valid.failures >= 3 ? " · Dead" : valid.successes >= 3 ? " · Stable" : "";
  deathRow.textContent = "☠ Death saves · ✓ " + valid.successes + " / ✕ " + valid.failures + state;
  deathRow.classList.remove("is-hidden");
}

let currentTokenId: string | null = null;
let currentFallback = "Unknown Character";
let refreshVersion = 0;
let statsRefreshVersion = 0;

async function renderCombatStats(tokenId: string) {
  const version = ++statsRefreshVersion;
  try {
    const [role, metadata, tokenItems] = await Promise.all([
      OBR.player.getRole(),
      OBR.scene.getMetadata(),
      OBR.scene.items.getItems([tokenId])
    ]);
    if (version !== statsRefreshVersion || tokenId !== currentTokenId) return;

    const tokenMeta = tokenItems[0]?.metadata;
    clearCombatStats();
    const shared = metadata[PLAYER_COMBAT_STATS_DATA_KEY] as Record<string, unknown> | undefined;
    const sharedStats = shared?.[tokenId];
    const stats = isCombatStats(sharedStats) ? sharedStats : null;
    const heightMap = metadata[PLAYER_HEIGHT_DATA_KEY];
    const height = heightMap && typeof heightMap === "object"
      ? (heightMap as Record<string, unknown>)[tokenId] : undefined;
    updateTurnContext(metadata, tokenId);
    const displayHeight = typeof height === "number" ? height : stats?.height;
    if (typeof displayHeight === "number" && Number.isFinite(displayHeight) && displayHeight !== 0) {
      addBadge(`${displayHeight}′`, "height-badge");
    }
    const tokenShowHpBar = tokenMeta?.[PLAYER_HP_BAR_VISIBILITY_KEY] !== false;
    const tokenShowHpNumbers = tokenMeta?.[PLAYER_HP_NUMBERS_VISIBILITY_KEY] !== false;
    if (role === "GM") {
      // GM cards must also work when the scene was opened in another browser
      // or the local storage scope has not been initialized yet.
      const published = mergeLegacyCombatStats({}, metadata[PLAYER_HP_BAR_DATA_KEY],
        metadata[PLAYER_AC_DATA_KEY], heightMap)[tokenId];
      let localStats: CombatStats | null = stats;
      const sceneId = metadata[COMBAT_SCENE_ID_KEY];
      if (!localStats && typeof sceneId === "string" && OBR.room.id) {
        try {
          localStats = readCombatStats(window.localStorage, { roomId: OBR.room.id, sceneId, tokenId });
        } catch { /* The shared scene data remains usable without local storage. */ }
      }
      if (published) {
        localStats = localStats
          ? { ...localStats, hp: localStats.hp ?? published.hp, ac: localStats.ac ?? published.ac }
          : published;
      }
      if (!localStats) return;
      if (displayHeight == null && typeof localStats.height === "number" && Number.isFinite(localStats.height) && localStats.height !== 0)
        addBadge(`${localStats.height}′`, "height-badge");
      if (localStats.hp?.current === 0) addDeathBadge(localStats.deathSaves);
      if (localStats.hp) {
        if (localStats.hp.temporary > 0) addBadge(`+${localStats.hp.temporary}`, "temp-badge");
        hpValue.textContent = `${localStats.hp.current} / ${localStats.hp.maximum}`;
        const percent = getPlayerHpBarPercent(localStats);
        hpFill.style.width = (percent ?? 0) + "%";
        hpPanel.classList.remove("is-hidden");
      }
      if (localStats.ac !== null) addBadge(`⛨ ${localStats.ac}`, "ac-badge");
      return;
    }

    const acMap = metadata[PLAYER_AC_DATA_KEY] as Record<string, unknown> | undefined;
    const ac = acMap?.[tokenId] ?? stats?.ac;
    if (typeof ac === "number" && Number.isFinite(ac) && ac >= 0) addBadge(`⛨ ${ac}`, "ac-badge");
    if (!tokenShowHpBar) return;
    const raw = metadata[PLAYER_HP_BAR_DATA_KEY];
    const map = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const hp = (stats?.hp ?? map[tokenId]) as { current?: unknown; maximum?: unknown; temporary?: unknown } | undefined;
    if (typeof hp?.temporary === "number" && Number.isFinite(hp.temporary) && hp.temporary > 0) addBadge(`+${hp.temporary}`, "temp-badge");
    if (!hp || typeof hp.current !== "number" || !Number.isFinite(hp.current) ||
        typeof hp.maximum !== "number" || !Number.isFinite(hp.maximum) || hp.maximum <= 0) return;
    if (hp.current === 0) {
      const shared = metadata[PLAYER_COMBAT_STATS_DATA_KEY] as Record<string, { deathSaves?: DeathSaves }> | undefined;
      addDeathBadge(shared?.[tokenId]?.deathSaves);
    }
    const percent = Math.max(0, Math.min(100, hp.current / hp.maximum * 100));
    hpValue.textContent = tokenShowHpNumbers ? `${hp.current} / ${hp.maximum}` : "";
    hpFill.style.width = percent + "%";
    hpPanel.classList.remove("is-hidden");
  } catch (error) {
    console.warn("Could not render combat stats in Your Turn card", error);
    if (version === statsRefreshVersion && tokenId === currentTokenId) clearCombatStats();
  }
}

async function focusCurrentToken() {
  const tokenId = currentTokenId;
  if (!tokenId) return;
  try {
    const items = await OBR.scene.items.getItems([tokenId]);
    if (!items.length) return;
    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    const scale = await OBR.viewport.getScale();
    const viewportWidth = await OBR.viewport.getWidth();
    const viewportHeight = await OBR.viewport.getHeight();
    const width = viewportWidth / scale, height = viewportHeight / scale;
    const center = bounds.center;
    await OBR.viewport.animateToBounds({
      min: { x: center.x - width / 2, y: center.y - height / 2 },
      max: { x: center.x + width / 2, y: center.y + height / 2 },
      width, height, center
    });
  } catch (error) { console.warn("Could not focus the turn token", error); }
}

function paintSnapshot(displayName: string, imageUrl: string | null) {
  name.textContent = displayName || "Unknown Character";
  if (imageUrl) { if (image.getAttribute("src") !== imageUrl) image.src = imageUrl; image.classList.remove("is-hidden"); }
  else { image.removeAttribute("src"); image.classList.add("is-hidden"); }
  root.classList.remove("is-hidden");
}

async function refreshToken(tokenId: string, fallback: string, version: number) {
  try {
    const items = await OBR.scene.items.getItems([tokenId]);
    if (version !== refreshVersion) return;
    const token = items[0];
    if (token) {
      name.textContent = getTokenDisplayName(token, fallback);
      renderConditions(token.metadata?.[CONDITIONS_KEY]);
    }
  } catch (error) { console.warn("Could not refresh Your Turn card", error); }
}

function showTurn(turn: { tokenId: string; name: string; imageUrl?: string }) {
  // Metadata and local SHOW messages can describe the same turn.
  // Keep the existing card visible while refreshing its details.
  if (currentTokenId === turn.tokenId && !root.classList.contains("is-hidden")) {
    currentFallback = turn.name || currentFallback;
    void refreshToken(turn.tokenId, currentFallback, ++refreshVersion);
    void renderCombatStats(turn.tokenId);
    return;
  }
  if (collapsed && currentTokenId !== null) {
    collapsed = false;
    root.classList.remove("is-collapsed");
    collapseButton.textContent = "⌃ TURN";
    collapseButton.title = "Collapse turn card";
    collapseButton.setAttribute("aria-expanded", "true");
    reportCollapsed();
  }
  currentTokenId = turn.tokenId;
  endButton.disabled = endPending;
  currentFallback = turn.name || "Unknown Character";
  const version = ++refreshVersion;
  renderConditions([]);
  clearCombatStats();
  paintSnapshot(currentFallback, turn.imageUrl || null);
  void refreshToken(currentTokenId, currentFallback, version);
  void renderCombatStats(turn.tokenId);
}

let endPending = false;
endButton.addEventListener("click", async () => {
  const tokenId = currentTokenId;
  if (!tokenId || endPending || endButton.disabled) return;
  endPending = true;
  endButton.disabled = true;
  try {
    const { endTurn } = await import("./turn-state");
    await endTurn(tokenId);
  } catch (error) {
    console.warn("Could not end turn", error);
    void OBR.notification.show("Could not end turn. Please try again.", "ERROR");
  } finally {
    endPending = false;
    endButton.disabled = false;
  }
});

image.title = "Focus this character on the scene";
image.setAttribute("role", "button");
image.setAttribute("tabindex", "0");
image.setAttribute("aria-label", "Focus this character token");
image.addEventListener("click", () => void focusCurrentToken());
image.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    void focusCurrentToken();
  }
});

// Card interaction is limited to its explicit controls.
const collapseButton = document.querySelector<HTMLButtonElement>("#collapse-turn")!;
let collapsed = new URLSearchParams(location.search).has("collapsed");
function reportCollapsed() {
  void OBR.broadcast.sendMessage(OVERLAY_CHANNEL, { type: "COLLAPSED", collapsed }, { destination: "LOCAL" });
  requestAnimationFrame(() => reportCardSize(true));
}
if (collapsed) {
  root.classList.add("is-collapsed");
  collapseButton.textContent = "⌄ TURN";
  collapseButton.title = "Expand turn card";
  collapseButton.setAttribute("aria-expanded", "false");
}
function revealExpandedCard() {
  window.clearTimeout(expandFallbackTimer);
  expandFallbackTimer = 0;
  if (expandWaitFrame) window.cancelAnimationFrame(expandWaitFrame);
  expandWaitFrame = 0;
  if (!expanding) return;
  expanding = false;
  collapsed = false;
  root.classList.add("is-expanding");
  root.classList.remove("is-collapsed");
  collapseButton.textContent = "⌃ TURN";
  collapseButton.title = "Collapse turn card";
  collapseButton.setAttribute("aria-expanded", "true");
  scheduleConditionLayout();
  requestAnimationFrame(() => {
    reportCardSize(true);
    requestAnimationFrame(() => root.classList.remove("is-expanding"));
  });
}

function finishExpand(targetWidth?: number) {
  if (!expanding) return;
  if (typeof targetWidth === "number" && Number.isFinite(targetWidth)) {
    expandTargetWidth = targetWidth;
  }
  const minReadyWidth = expandTargetWidth > 0 ? expandTargetWidth - 16 : 200;
  const checkViewport = () => {
    if (!expanding) return;
    // Wait until the mobile browser actually finishes widening the iframe before showing content.
    if (window.innerWidth >= minReadyWidth) {
      revealExpandedCard();
      return;
    }
    expandWaitFrame = window.requestAnimationFrame(checkViewport);
  };
  if (expandWaitFrame) window.cancelAnimationFrame(expandWaitFrame);
  checkViewport();
}

function finishCollapse() {
  window.clearTimeout(collapseTimer);
  collapseTimer = 0;
  if (!collapsing) return;
  collapsing = false;
  collapsed = true;
  root.classList.remove("is-collapsing");
  root.classList.add("is-collapsed");
  collapseButton.textContent = "⌄ TURN";
  collapseButton.title = "Expand turn card";
  collapseButton.setAttribute("aria-expanded", "false");
  reportCollapsed();
}

collapseButton.addEventListener("click", () => {
  if (collapsed) {
    if (expanding) return;
    expanding = true;
    expandTargetWidth = 0;
    void OBR.broadcast.sendMessage(OVERLAY_CHANNEL, { type: "EXPAND" }, { destination: "LOCAL" });
    window.clearTimeout(expandFallbackTimer);
    expandFallbackTimer = window.setTimeout(revealExpandedCard, 350);
    return;
  }
  if (collapsing) return;
  window.clearTimeout(expandFallbackTimer);
  expandFallbackTimer = 0;
  if (expandWaitFrame) window.cancelAnimationFrame(expandWaitFrame);
  expandWaitFrame = 0;
  expanding = false;
  collapsing = true;
  collapseButton.textContent = "⌄ TURN";
  collapseButton.title = "Expand turn card";
  collapseButton.setAttribute("aria-expanded", "false");
  root.classList.remove("is-expanding");
  root.classList.add("is-collapsing");
  window.clearTimeout(collapseTimer);
  collapseTimer = window.setTimeout(finishCollapse, 115);
});


OBR.onReady(async () => {
  let enabled = true;
  OBR.scene.onMetadataChange(meta => {
    syncConditionMetadata(meta);
    enabled = isTurnCardEnabled(meta);
    const turn = meta[TURN_METADATA_KEY];
    if (enabled && isActiveTurn(turn)) {
      updateTurnContext(meta, turn.tokenId);
      showTurn(turn);
    } else {
      refreshVersion++;
      statsRefreshVersion++;
      currentTokenId = null;
      updateTurnContext(meta, null);
      clearCombatStats();
      root.classList.add("is-hidden");
    }
  });
  OBR.broadcast.onMessage(OVERLAY_CHANNEL, event => {
    const message = event.data as { type?: string; width?: number; turn?: { tokenId: string; name: string; imageUrl?: string } };
    if (message.type === "HIDE") {
      refreshVersion++;
      statsRefreshVersion++;
      currentTokenId = null;
      clearCombatStats();
      root.classList.add("is-hidden");
    } else if (message.type === "EXPANDED") {
      finishExpand(message.width);
    } else if (message.type === "SHOW" && message.turn && enabled) showTurn(message.turn);
  });
  OBR.scene.items.onChange(items => {
    const tokenId = currentTokenId;
    if (!tokenId) return;
    const item = items.find(candidate => candidate.id === tokenId);
    if (item) {
      name.textContent = getTokenDisplayName(item, currentFallback);
      renderConditions(item.metadata?.[CONDITIONS_KEY]);
      void renderCombatStats(tokenId);
    }
  });
  window.addEventListener("storage", () => {
    if (currentTokenId) void renderCombatStats(currentTokenId);
  });

  try {
    const metadata = await OBR.scene.getMetadata();
    syncConditionMetadata(metadata);
    enabled = isTurnCardEnabled(metadata);
    const turn = metadata[TURN_METADATA_KEY];
    if (enabled && isActiveTurn(turn)) {
      updateTurnContext(metadata, turn.tokenId);
      showTurn(turn);
    }
  } catch (error) { console.warn("Could not restore the active turn in Your Turn card", error); }
  void OBR.broadcast.sendMessage(OVERLAY_CHANNEL, { type: "READY" }, { destination: "LOCAL" });
  const params = new URLSearchParams(window.location.search);
  const initialTokenId = params.get("tokenId");
  if (initialTokenId && enabled) {
    showTurn({
      tokenId: initialTokenId,
      name: params.get("name") || "Unknown Character",
      imageUrl: params.get("imageUrl") || undefined
    });
  }
});
