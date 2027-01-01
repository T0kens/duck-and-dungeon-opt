import OBR from "@owlbear-rodeo/sdk";
import {
  CONDITIONS_KEY,
  CUSTOM_CONDITIONS_KEY,
  STANDARD_CONDITION_COLORS_KEY,
  STANDARD_CONDITION_ICONS_KEY,
  CONDITION_MODAL_ID,
  CONDITION_DISPLAY_KEY,
  CONDITION_BADGE_KEY,
  type PlayerCondition
} from "./constants";
import { STANDARD_CONDITIONS, normalizeCondition } from "./condition-defaults";
import { isConditionDisplayEnabled } from "./condition-badge-layout";
import "./conditions.css";

const itemId = new URLSearchParams(location.search).get("itemId");
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let active: PlayerCondition[] = [];
let custom: PlayerCondition[] = [];
let characterName = "Character";
let showOnToken = true;
let standardColors: Record<string, string> = {};
let standardIcons: Record<string, string> = {};
let conditionSearch = "";
let isCustomizing = false;
const status = el<HTMLElement>("status");
const appEl = document.querySelector<HTMLElement>(".app")!;
const customizeButton = el<HTMLButtonElement>("toggle-customize");

const standard = () =>
  STANDARD_CONDITIONS.map(c => ({
    ...c,
    color: standardColors[c.id] || c.color,
    icon: standardIcons[c.id]?.trim() || c.icon
  }));

const normalizeActiveCondition = (condition: PlayerCondition): PlayerCondition =>
  normalizeCondition(condition, custom, standardColors, standardIcons);

function makeChip(c: PlayerCondition) {
  const selected = active.some(x => x.id === c.id);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "condition-chip" + (selected ? " selected" : "");
  b.style.setProperty("--condition-color", c.color);
  const icon = document.createElement("span");
  icon.className = "condition-icon";
  icon.textContent = c.icon;
  const name = document.createElement("span");
  name.className = "condition-name";
  name.textContent = c.name;
  const action = document.createElement("span");
  action.className = "condition-action";
  action.textContent = selected ? "−" : "+";
  b.append(icon, name, action);
  b.title = c.name + (selected ? " (Click to remove)" : " (Click to add)");
  b.addEventListener("click", () => void toggle(c));
  return b;
}

function makeOption(c: PlayerCondition, kind: "standard" | "custom") {
  const wrapper = document.createElement("div");
  wrapper.className = "condition-option";
  const chip = makeChip(c);
  wrapper.append(chip);

  const picker = document.createElement("input");
  picker.type = "color";
  picker.className = "condition-color-picker";
  picker.value = c.color;
  picker.title = "Change " + c.name + " color";
  picker.setAttribute("aria-label", "Change " + c.name + " color");
  picker.addEventListener("change", () => void updateColor(c, picker.value, kind));

  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "condition-reset";
  reset.textContent = "↺";
  reset.title = kind === "standard"
    ? "Reset " + c.name + " color and icon"
    : "Reset " + c.name + " to its default color";
  reset.setAttribute("aria-label", reset.title);
  reset.addEventListener("click", () => void resetCondition(c, kind));

  const iconPicker = document.createElement("input");
  iconPicker.type = "text";
  iconPicker.className = "condition-icon-picker";
  iconPicker.value = c.icon || (kind === "standard" ? "" : "⭐");
  iconPicker.maxLength = 8;
  iconPicker.title = "Edit " + c.name + " emoji or text";
  iconPicker.setAttribute("aria-label", "Edit " + c.name + " emoji or text");
  iconPicker.addEventListener("change", () => void updateIcon(c, iconPicker.value, kind));

  wrapper.append(reset, picker, iconPicker);

  if (kind === "custom") {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "condition-delete";
    remove.textContent = "×";
    remove.title = "Delete " + c.name;
    remove.addEventListener("click", () => void deleteCustom(c));
    wrapper.append(remove);
  }
  return wrapper;
}

let clearArmed = false;
let clearConfirmTimer = 0;
function disarmClearConditions() {
  clearArmed = false;
  window.clearTimeout(clearConfirmTimer);
  const btn = el<HTMLButtonElement>("clear-conditions");
  btn.textContent = "Clear Conditions";
  btn.classList.remove("is-armed");
}

function render() {
  el<HTMLElement>("character-name").textContent = characterName;
  el<HTMLElement>("active-count").textContent = String(active.length);
  const clearBtn = el<HTMLButtonElement>("clear-conditions");
  clearBtn.disabled = active.length === 0;
  if (active.length === 0 && clearArmed) disarmClearConditions();
  el<HTMLInputElement>("show-on-token").checked = showOnToken;
  const a = el<HTMLDivElement>("active-list");
  a.replaceChildren();
  if (!active.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "No active conditions.";
    a.append(p);
  }
  active.forEach(c => {
    const b = makeChip(c);
    b.classList.add("active-entry");
    a.append(b);
  });
  const query = conditionSearch.trim().toLowerCase();
  const standardItems = standard().filter(c => !query || c.name.toLowerCase().includes(query));
  const customItems = custom.filter(c => !query || c.name.toLowerCase().includes(query));
  el<HTMLDivElement>("standard-list").replaceChildren(...standardItems.map(c => makeOption(c, "standard")));
  el<HTMLDivElement>("custom-list").replaceChildren(...customItems.map(c => makeOption(c, "custom")));
  el<HTMLElement>("custom-count").textContent = String(custom.length);
}

// Legacy shared markers are cleaned up here; live borderless top-left rendering runs in background.ts.
async function cleanupLegacyBadges(): Promise<void> {
  if (!itemId) return;
  try {
    const attached = await OBR.scene.items.getItemAttachments([itemId]);
    const legacy = attached.filter(item => item.metadata?.[CONDITION_BADGE_KEY] === true);
    if (legacy.length) await OBR.scene.items.deleteItems(legacy.map(item => item.id));
  } catch (error) {
    console.warn("Could not clean up legacy condition markers", error);
  }
}

let activeSaveQueue: Promise<void> = Promise.resolve();
let activeWritePending = 0;
let lastActiveWriteAt = 0;
let displayWritePending = 0;
let expectedDisplayValue: boolean | null = null;

async function saveActive() {
  if (!itemId) return;
  activeSaveQueue = activeSaveQueue
    .catch(error => { console.error("Previous condition save failed", error); })
    .then(async () => {
      const snapshot = active.map(condition => ({ ...condition }));
      activeWritePending++;
      lastActiveWriteAt = Date.now();
      try {
        await OBR.scene.items.updateItems([itemId], drafts => {
          for (const d of drafts) {
            d.metadata ??= {};
            d.metadata[CONDITIONS_KEY] = snapshot;
          }
        });
        lastActiveWriteAt = Date.now();
      } finally {
        activeWritePending--;
      }
    });
  await activeSaveQueue;
  await cleanupLegacyBadges();
  status.textContent = "Conditions saved and synced.";
}

async function toggle(c: PlayerCondition) {
  active = active.some(x => x.id === c.id)
    ? active.filter(x => x.id !== c.id)
    : [...active, { ...c }];
  render();
  try {
    await saveActive();
  } catch (error) {
    status.textContent = "Could not save. Check your permission.";
    console.error(error);
  }
}

async function clearAllConditions() {
  if (active.length === 0) return;
  if (!clearArmed) {
    clearArmed = true;
    const btn = el<HTMLButtonElement>("clear-conditions");
    btn.textContent = "Confirm Clear?";
    btn.classList.add("is-armed");
    window.clearTimeout(clearConfirmTimer);
    clearConfirmTimer = window.setTimeout(disarmClearConditions, 4000);
    return;
  }
  disarmClearConditions();
  active = [];
  render();
  try {
    await saveActive();
    status.textContent = "All conditions cleared and synced.";
  } catch (error) {
    status.textContent = "Could not clear conditions. Check your permission.";
    console.error(error);
  }
}

async function saveStandardColors() {
  await OBR.scene.setMetadata({ [STANDARD_CONDITION_COLORS_KEY]: standardColors });
}

async function saveStandardIcons() {
  await OBR.scene.setMetadata({ [STANDARD_CONDITION_ICONS_KEY]: standardIcons });
}

async function resetCondition(c: PlayerCondition, kind: "standard" | "custom") {
  if (kind === "standard") {
    const base = STANDARD_CONDITIONS.find(x => x.id === c.id);
    if (!base) return;
    const nextColors = { ...standardColors };
    delete nextColors[c.id];
    const nextIcons = { ...standardIcons };
    delete nextIcons[c.id];
    standardColors = nextColors;
    standardIcons = nextIcons;
    active = active.map(x => x.id === c.id ? { ...x, color: base.color, icon: base.icon } : x);
    render();
    try {
      await OBR.scene.setMetadata({
        [STANDARD_CONDITION_COLORS_KEY]: standardColors,
        [STANDARD_CONDITION_ICONS_KEY]: standardIcons
      });
      if (active.some(x => x.id === c.id)) await saveActive();
      status.textContent = c.name + " reset to default.";
    } catch (error) {
      status.textContent = "Could not reset condition.";
      console.error(error);
    }
    return;
  }
  await updateColor(c, c.defaultColor || "#8b7cf6", "custom");
}

async function updateColor(c: PlayerCondition, color: string, kind: "standard" | "custom") {
  if (kind === "standard") {
    standardColors = { ...standardColors, [c.id]: color };
    active = active.map(x => x.id === c.id ? { ...x, color } : x);
    render();
    try {
      await saveStandardColors();
      if (active.some(x => x.id === c.id)) await saveActive();
      status.textContent = c.name + " color updated for everyone.";
    } catch (error) {
      status.textContent = "Could not save color.";
      console.error(error);
    }
  } else {
    custom = custom.map(x => x.id === c.id ? { ...x, defaultColor: x.defaultColor || x.color, color } : x);
    active = active.map(x => x.id === c.id ? { ...x, color } : x);
    render();
    try {
      await OBR.scene.setMetadata({ [CUSTOM_CONDITIONS_KEY]: custom });
      if (active.some(x => x.id === c.id)) await saveActive();
      status.textContent = c.name + " color updated for everyone.";
    } catch (error) {
      status.textContent = "Could not save color.";
      console.error(error);
    }
  }
}

async function updateIcon(c: PlayerCondition, icon: string, kind: "standard" | "custom") {
  const trimmed = icon.trim();
  if (kind === "standard") {
    const base = STANDARD_CONDITIONS.find(entry => entry.id === c.id);
    const nextIcons = { ...standardIcons };
    if (!trimmed || trimmed === base?.icon) delete nextIcons[c.id];
    else nextIcons[c.id] = trimmed;
    standardIcons = nextIcons;
    const resolvedIcon = trimmed || base?.icon || c.icon;
    active = active.map(entry => entry.id === c.id ? { ...entry, icon: resolvedIcon } : entry);
    render();
    try {
      await saveStandardIcons();
      if (active.some(entry => entry.id === c.id)) await saveActive();
      status.textContent = c.name + " icon updated for everyone.";
    } catch (error) {
      status.textContent = "Could not save icon.";
      console.error(error);
    }
    return;
  }

  const nextIcon = trimmed || "⭐";
  custom = custom.map(entry => entry.id === c.id ? { ...entry, icon: nextIcon } : entry);
  active = active.map(entry => entry.id === c.id ? { ...entry, icon: nextIcon } : entry);
  render();
  try {
    await OBR.scene.setMetadata({ [CUSTOM_CONDITIONS_KEY]: custom });
    if (active.some(entry => entry.id === c.id)) await saveActive();
    status.textContent = c.name + " icon updated for everyone.";
  } catch (error) {
    status.textContent = "Could not save icon.";
    console.error(error);
  }
}

async function deleteCustom(c: PlayerCondition) {
  custom = custom.filter(x => x.id !== c.id);
  active = active.filter(x => x.id !== c.id);
  render();
  try {
    await OBR.scene.setMetadata({ [CUSTOM_CONDITIONS_KEY]: custom });
    await saveActive();
    status.textContent = c.name + " deleted.";
  } catch (error) {
    status.textContent = "Could not delete condition.";
    console.error(error);
  }
}

async function setShowOnToken(value: boolean) {
  if (!itemId) return;
  showOnToken = value;
  render();
  try {
    displayWritePending++;
    expectedDisplayValue = value;
    await OBR.scene.items.updateItems([itemId], drafts => {
      for (const d of drafts) {
        d.metadata ??= {};
        d.metadata[CONDITION_DISPLAY_KEY] = value;
      }
    });
    await cleanupLegacyBadges();
    status.textContent = showOnToken
      ? "Condition icons are visible above this token."
      : "Condition icons are hidden. Conditions are still saved.";
  } catch (error) {
    showOnToken = !value;
    render();
    status.textContent = "Could not update display setting.";
    console.error(error);
  } finally {
    displayWritePending--;
  }
}

async function addCustom(name: string, color: string, icon: string) {
  const clean = name.trim();
  const id = "custom-" + clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!clean) return;
  if ([...standard(), ...custom].some(c => c.id === id || c.name.toLowerCase() === clean.toLowerCase())) {
    status.textContent = "That condition already exists.";
    return;
  }
  const c: PlayerCondition = {
    id,
    name: clean,
    color,
    defaultColor: color,
    icon: icon.trim() || "⭐",
    custom: true
  };
  custom = [...custom, c];
  await OBR.scene.setMetadata({ [CUSTOM_CONDITIONS_KEY]: custom });
  render();
  await toggle(c);
}

async function init() {
  if (!itemId) {
    status.textContent = "No character selected.";
    return;
  }
  await OBR.onReady(async () => {
    const items = await OBR.scene.items.getItems();
    const item = items.find(i => i.id === itemId);
    if (!item) {
      status.textContent = "Character not found in this scene.";
      return;
    }
    characterName = item.name || "Unnamed Character";
    const stored = item.metadata?.[CONDITIONS_KEY];
    active = Array.isArray(stored) ? stored as PlayerCondition[] : [];
    showOnToken = isConditionDisplayEnabled(item.metadata);

    const meta = await OBR.scene.getMetadata();
    const saved = meta[CUSTOM_CONDITIONS_KEY];
    const savedColors = meta[STANDARD_CONDITION_COLORS_KEY];
    const savedIcons = meta[STANDARD_CONDITION_ICONS_KEY];
    custom = Array.isArray(saved)
      ? (saved as PlayerCondition[]).map(c => ({ ...c, defaultColor: c.defaultColor || c.color, icon: c.icon || "⭐" }))
      : [];
    standardColors = savedColors && typeof savedColors === "object" ? savedColors as Record<string, string> : {};
    standardIcons = savedIcons && typeof savedIcons === "object" ? savedIcons as Record<string, string> : {};
    active = active.map(normalizeActiveCondition);
    render();
    void cleanupLegacyBadges();

    OBR.scene.items.onChange(next => {
      const current = next.find(i => i.id === itemId);
      if (!current) return;
      const incoming = current.metadata?.[CONDITIONS_KEY];
      const incomingActive = Array.isArray(incoming) ? incoming as PlayerCondition[] : [];
      const sameAsLocal = JSON.stringify(incomingActive) === JSON.stringify(active);
      if (!activeWritePending && !(Date.now() - lastActiveWriteAt < 700 && !sameAsLocal)) {
        active = incomingActive.map(normalizeActiveCondition);
      }
      const incomingDisplay = isConditionDisplayEnabled(current.metadata);
      if (!displayWritePending || incomingDisplay === expectedDisplayValue) showOnToken = incomingDisplay;
      render();
    });

    OBR.scene.onMetadataChange(next => {
      const value = next[CUSTOM_CONDITIONS_KEY];
      const colors = next[STANDARD_CONDITION_COLORS_KEY];
      const icons = next[STANDARD_CONDITION_ICONS_KEY];
      custom = Array.isArray(value)
        ? (value as PlayerCondition[]).map(c => ({ ...c, defaultColor: c.defaultColor || c.color, icon: c.icon || "⭐" }))
        : [];
      standardColors = colors && typeof colors === "object" ? colors as Record<string, string> : {};
      standardIcons = icons && typeof icons === "object" ? icons as Record<string, string> : {};
      active = active.map(normalizeActiveCondition);
      render();
    });
  });
}

customizeButton.addEventListener("click", () => {
  isCustomizing = !isCustomizing;
  appEl.classList.toggle("is-customizing", isCustomizing);
  customizeButton.setAttribute("aria-pressed", String(isCustomizing));
  customizeButton.textContent = isCustomizing ? "✓ Done" : "⚙ Customize";
});
el<HTMLButtonElement>("close").addEventListener("click", () => void OBR.modal.close(CONDITION_MODAL_ID));
el<HTMLButtonElement>("clear-conditions").addEventListener("click", () => void clearAllConditions());
el<HTMLInputElement>("show-on-token").addEventListener("change", event =>
  void setShowOnToken((event.currentTarget as HTMLInputElement).checked)
);
el<HTMLInputElement>("condition-search").addEventListener("input", event => {
  conditionSearch = (event.currentTarget as HTMLInputElement).value;
  render();
  const search = el<HTMLInputElement>("condition-search");
  search.focus();
  search.setSelectionRange(search.value.length, search.value.length);
});
document.addEventListener("keydown", event => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey &&
      !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
    event.preventDefault();
    el<HTMLInputElement>("condition-search").focus();
  }
  if (event.key === "Escape" && document.activeElement === el<HTMLInputElement>("condition-search")) {
    el<HTMLInputElement>("condition-search").value = "";
    conditionSearch = "";
    render();
  }
});
el<HTMLFormElement>("custom-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = el<HTMLInputElement>("custom-name");
  const color = el<HTMLInputElement>("custom-color");
  const icon = el<HTMLInputElement>("custom-icon");
  void addCustom(name.value, color.value, icon.value).then(() => {
    name.value = "";
    icon.value = "⭐";
  }).catch(error => {
    status.textContent = "Could not create custom condition.";
    console.error(error);
  });
});

void init();
