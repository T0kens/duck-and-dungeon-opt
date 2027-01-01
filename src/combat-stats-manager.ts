import OBR from "@owlbear-rodeo/sdk";
import { applyHpAdjustment, getBrowserLocalStorage, readCombatStats, type CombatStats } from "./combat-stats";
import {
  getCombatStatsScope,
  getTokenHpBarSetting,
  getTokenHpNumbersSetting,
  setTokenHpBarSetting,
  setTokenHpNumbersSetting,
  getPlayerCombatStatsEditSetting,
  setPlayerCombatStatsEditSetting,
  getSharedCombatStatsMap,
  migrateGmLocalCombatStatsToShared,
  saveSharedCombatStats
} from "./combat-runtime";
import { resolveDeathSave, type DeathSaves } from "./death-saves";
import "./combat-manager.css";

const status = document.getElementById("status") as HTMLElement;
const nameEl = document.getElementById("token-name") as HTMLElement;
const current = document.getElementById("hp-current") as HTMLInputElement;
const maximum = document.getElementById("hp-maximum") as HTMLInputElement;
const temporary = document.getElementById("hp-temporary") as HTMLInputElement;
const ac = document.getElementById("ac") as HTMLInputElement;
const height = document.getElementById("height") as HTMLInputElement;
const showHpBar = document.getElementById("show-hp-bar") as HTMLInputElement;
const showHpNumbers = document.getElementById("show-hp-numbers") as HTMLInputElement;
const allowPlayerEdit = document.getElementById("allow-player-edit") as HTMLInputElement;
const hpAdjustment = document.getElementById("hp-adjustment") as HTMLInputElement;
const adjustmentButton = document.getElementById("apply-adjustment") as HTMLButtonElement;

let tokenId: string | null = null;
let isGm = false;
let saving = Promise.resolve();
let deathState: DeathSaves = { successes: 0, failures: 0 };
let canEdit = false;
const deathPanel = document.getElementById("death-saves") as HTMLElement;
const successes = document.getElementById("death-successes") as HTMLInputElement;
const failures = document.getElementById("death-failures") as HTMLInputElement;
const rollButton = document.getElementById("roll-death-save") as HTMLButtonElement;
const deathResult = document.getElementById("death-result") as HTMLOutputElement;

function updateDeathPanel() {
  const atZero = current.value.trim() !== "" && Number(current.value) === 0;
  deathPanel.hidden = !atZero;
  successes.value = String(deathState.successes);
  failures.value = String(deathState.failures);
  rollButton.disabled = !canEdit || deathState.successes >= 3 || deathState.failures >= 3;
  successes.disabled = failures.disabled = !canEdit;
  if (atZero && deathState.failures >= 3) deathResult.textContent = "Dead";
  else if (atZero && deathState.successes >= 3) deathResult.textContent = "Stable";
}


function numberOrNull(input: HTMLInputElement): number | null {
  if (input.value.trim() === "") return null;
  const value = Number(input.value);
  return Number.isFinite(value) ? value : NaN;
}
function setStatus(message: string, error = false) {
  status.textContent = message;
  status.style.color = error ? "#ff9b9b" : "#9aafc1";
}
function populate(stats: CombatStats | undefined) {
  current.value = ""; maximum.value = ""; temporary.value = ""; ac.value = ""; height.value = "";
  deathState = stats?.deathSaves ? { ...stats.deathSaves } : { successes: 0, failures: 0 };
  if (stats?.hp) {
    current.value = String(stats.hp.current);
    maximum.value = String(stats.hp.maximum);
    if (stats.hp.temporary > 0) temporary.value = String(stats.hp.temporary);
  }
  if (stats?.ac !== null && stats?.ac !== undefined) ac.value = String(stats.ac);
  if (stats?.height !== null && stats?.height !== undefined) height.value = String(stats.height);
  updateDeathPanel();
}
async function saveStats() {
  if (!tokenId) return;
  if (!isGm && !(await getPlayerCombatStatsEditSetting())) { setStatus("Editing disabled by GM", true); return; }
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const hpTemporary = numberOrNull(temporary) ?? 0;
  const armorClass = numberOrNull(ac);
  const tokenHeight = numberOrNull(height);
  const hasAnyHp = hpCurrent !== null || hpMaximum !== null || hpTemporary > 0;
  if (hasAnyHp && (hpCurrent === null || hpMaximum === null || !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || !Number.isFinite(hpTemporary) || hpCurrent < 0 || hpMaximum <= 0 || hpTemporary < 0)) {
    setStatus("Check HP values", true); return;
  }
  if (armorClass !== null && (!Number.isFinite(armorClass) || armorClass < 0)) { setStatus("AC must be zero or greater, or blank", true); return; }
  if (tokenHeight !== null && !Number.isFinite(tokenHeight)) { setStatus("Height must be a finite number in feet, or blank", true); return; }
  const normalizedHeight = tokenHeight === 0 ? null : tokenHeight;
  if (hpCurrent !== 0) deathState = { successes: 0, failures: 0 };
  const stats: CombatStats = { hp: hasAnyHp ? { current: hpCurrent as number, maximum: hpMaximum as number, temporary: hpTemporary } : null, ac: armorClass, height: normalizedHeight,
    ...(hpCurrent === 0 ? { deathSaves: { ...deathState } } : {}) };
  updateDeathPanel();
  saving = saving.then(async () => {
    await saveSharedCombatStats(tokenId as string, stats);
    window.dispatchEvent(new CustomEvent("duck-and-dungeon-opt:stats-updated", { detail: { tokenId } }));
    setStatus("Saved");
  }).catch(error => setStatus(error instanceof Error ? error.message : "Could not save stats", true));
  await saving;
}
async function applyAdjustment() {
  if (!tokenId) return;
  const raw = hpAdjustment.value.trim();
  if (!/^\+?\d+(?:\.\d+)?$|^-\d+(?:\.\d+)?$/.test(raw) || Number(raw) === 0) { setStatus("Enter a non-zero number (12 for damage, +12 for healing)", true); return; }
  const amount = raw.startsWith("+") || raw.startsWith("-") ? Number(raw) : -Number(raw);
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const hpTemporary = numberOrNull(temporary) ?? 0;
  if (hpCurrent === null || hpMaximum === null || !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || hpMaximum <= 0 || hpTemporary < 0) {
    setStatus("Set valid HP and Max HP first", true); return;
  }
  const nextHp = applyHpAdjustment({ current: hpCurrent, maximum: hpMaximum, temporary: hpTemporary }, amount);
  current.value = String(nextHp.current);
  temporary.value = nextHp.temporary > 0 ? String(nextHp.temporary) : "";
  hpAdjustment.value = "";
  await saveStats();
}
async function init() {
  await OBR.onReady(async () => {
    isGm = await OBR.player.getRole() === "GM";
    const requestedItemId = new URLSearchParams(window.location.search).get("itemId");
    const selection = await OBR.player.getSelection();
    const targetIds = requestedItemId ? [requestedItemId] : selection;
    if (!targetIds?.length) { setStatus("Select one token", true); return; }
    const selectedItems = await OBR.scene.items.getItems(targetIds);
    const token = selectedItems.find(item => item.layer !== "ATTACHMENT");
    if (!token) { setStatus("Select a token", true); return; }
    tokenId = token.id;
    nameEl.textContent = token.name || "Unnamed Token";
    try {
      if (isGm) await migrateGmLocalCombatStatsToShared();
      const shared = await getSharedCombatStatsMap();
      let saved: CombatStats | undefined = shared[token.id];
      // One-time migration for existing GM-local records from earlier versions.
      if (!saved && isGm) {
        const scope = await getCombatStatsScope(token.id);
        saved = readCombatStats(getBrowserLocalStorage(), scope) ?? undefined;
        if (saved) await saveSharedCombatStats(token.id, saved);
      }
      populate(saved);
      if (isGm) {
        canEdit = true;
        const [barVisible, numbersVisible, permission] = await Promise.all([
          getTokenHpBarSetting(token.id),
          getTokenHpNumbersSetting(token.id),
          getPlayerCombatStatsEditSetting()
        ]);
        showHpBar.checked = barVisible;
        showHpNumbers.checked = numbersVisible;
        showHpNumbers.addEventListener("change", async () => {
          showHpNumbers.disabled = true;
          try { await setTokenHpNumbersSetting(token.id, showHpNumbers.checked); setStatus(showHpNumbers.checked ? "Players see HP numbers" : "HP numbers hidden for this token"); }
          catch (error) { showHpNumbers.checked = !showHpNumbers.checked; setStatus(error instanceof Error ? error.message : "Could not save visibility", true); }
          finally { showHpNumbers.disabled = false; }
        });
        allowPlayerEdit.checked = permission;
        allowPlayerEdit.addEventListener("change", async () => {
          allowPlayerEdit.disabled = true;
          try { await setPlayerCombatStatsEditSetting(allowPlayerEdit.checked); setStatus(allowPlayerEdit.checked ? "Player editing enabled" : "Player editing disabled"); }
          catch (error) { allowPlayerEdit.checked = !allowPlayerEdit.checked; setStatus(error instanceof Error ? error.message : "Could not update permission", true); }
          finally { allowPlayerEdit.disabled = false; }
        });
      } else {
        showHpBar.closest("label")?.setAttribute("hidden", "true");
        showHpNumbers.closest("label")?.setAttribute("hidden", "true");
        allowPlayerEdit.closest("label")?.setAttribute("hidden", "true");
        const allowed = await getPlayerCombatStatsEditSetting();
        canEdit = allowed;
        if (!allowed) { setStatus("Editing disabled by GM"); document.querySelectorAll("#hp-current,#hp-maximum,#hp-temporary,#ac,#height,#hp-adjustment,#apply-adjustment").forEach(node => (node as HTMLInputElement).disabled = true); }
      }
      setStatus(isGm ? "GM · Auto-save" : "Player editing");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not load stats", true); return; }

    updateDeathPanel();
    if (deathState.lastRoll !== undefined) deathResult.textContent = "Roll: " + deathState.lastRoll;
    current.addEventListener("input", () => {
      if (current.value.trim() !== "" && Number(current.value) > 0) {
        deathState = { successes: 0, failures: 0 };
        deathResult.textContent = "";
      }
      updateDeathPanel();
    });
    const editDeathCounts = () => {
      const a = Number(successes.value), b = Number(failures.value);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a > 3 || b > 3) return;
      deathState = { successes: a, failures: b };
      deathResult.textContent = "";
      updateDeathPanel();
      void saveStats();
    };
    successes.addEventListener("change", editDeathCounts);
    failures.addEventListener("change", editDeathCounts);
    rollButton.addEventListener("click", async () => {
      if (!canEdit || Number(current.value) !== 0) return;
      try {
        const roll = Math.floor(Math.random() * 20) + 1;
        const result = resolveDeathSave(deathState, roll);
        deathState = result.saves;
        if (result.recover) current.value = String(Math.min(1, numberOrNull(maximum) ?? 1));
        updateDeathPanel();
        deathResult.textContent = "Roll: " + roll + " · " +
          (result.recover ? "+1 HP" : roll === 1 ? "2 Fails" : roll >= 10 ? "Success" : "Fail");
        await saveStats();
      } catch (error) { setStatus(error instanceof Error ? error.message : "Roll failed", true); }
    });

    let timeout = 0;
    const scheduleSave = () => { window.clearTimeout(timeout); timeout = window.setTimeout(() => void saveStats(), 220); };
    [current, maximum, temporary, ac, height].forEach(input => { input.addEventListener("input", scheduleSave); input.addEventListener("change", () => void saveStats()); });
    height.addEventListener("change", () => { if (numberOrNull(height) === 0) height.value = ""; });
    showHpBar.addEventListener("change", async () => {
      if (!tokenId) return;
      showHpBar.disabled = true;
      try { await setTokenHpBarSetting(tokenId, showHpBar.checked); setStatus(showHpBar.checked ? "Players see HP bar" : "HP bar hidden for this token"); }
      catch (error) { showHpBar.checked = !showHpBar.checked; setStatus(error instanceof Error ? error.message : "Could not save visibility", true); }
      finally { showHpBar.disabled = false; }
    });
    adjustmentButton.addEventListener("click", () => void applyAdjustment());
    hpAdjustment.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); void applyAdjustment(); } });
    OBR.scene.items.onChange(items => { const selected = items.find(item => item.id === tokenId); if (selected && selected.name !== nameEl.textContent) nameEl.textContent = selected.name || "Unnamed Token"; });
  });
}
void init();
