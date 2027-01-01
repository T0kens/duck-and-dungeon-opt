import OBR, { isImage } from "@owlbear-rodeo/sdk";
import type { Item } from "@owlbear-rodeo/sdk";
import { INITIATIVE_KEY, readInitiative, setRound, removeCombatant, moveCombatant, sortInitiative } from "./initiative-model";
import { INITIATIVE_SYNC_CHANNEL, readInitiativeState, saveInitiative, setInitiativeValue, advanceInitiative, focusInitiativeItem, reorderInitiative, previousInitiative, setInitiativeTurn, setTurnCardEnabled, endCombat } from "./initiative-service";
import { TURN_METADATA_KEY, isActiveTurn, isTurnCardEnabled } from "./constants";
import { getTokenDisplayName } from "./token-name";
import "./initiative.css";

const list = document.querySelector<HTMLElement>("#list")!;
const status = document.querySelector<HTMLElement>("#status")!;
const next = document.querySelector<HTMLButtonElement>("#next")!;
const previous = document.querySelector<HTMLButtonElement>("#previous")!;
const sort = document.querySelector<HTMLButtonElement>("#sort")!;
const menu = document.querySelector<HTMLElement>("#sort-menu")!;
const roundButton = document.querySelector<HTMLButtonElement>("#round")!;
const roundControls = document.querySelector<HTMLElement>("#round-controls")!;
const roundInput = document.querySelector<HTMLInputElement>("#round-input")!;
const cardSetting = document.querySelector<HTMLInputElement>("#turn-card-enabled")!;
let cardEnabled = true;
let gm = false;
let active: string | null = null;
let items = new Map<string, Item>();
let state = readInitiative(undefined);
let confirming: string | null = null;
let dragged: string | null = null;
let busy = false;
let editing = false;
let editingId: string | null = null;
let selectedIds = new Set<string>();
let pendingReveal: string | null = null;
let deferredRender = false;
let dragPreview: HTMLElement | null = null;
let panelHeight = 0;
let panelResizeFrame = 0;
let maxPanelHeight = 440;

function resizePanel() {
  if (panelResizeFrame) return;
  panelResizeFrame = requestAnimationFrame(() => {
    panelResizeFrame = 0;
    const bodyStyle = getComputedStyle(document.body);
    const fixed = Array.from(document.body.children).filter(el => el !== list && !el.classList.contains("drag-preview") && el.tagName !== "SCRIPT" && getComputedStyle(el).display !== "none")
      .reduce((sum, el) => sum + (el as HTMLElement).offsetHeight + parseFloat(bodyStyle.rowGap || "0"), 0);
    const rows = Array.from(list.children).reduce((sum, el) => sum + (el as HTMLElement).offsetHeight, 0);
    const height = Math.min(maxPanelHeight, Math.max(100, Math.ceil(fixed + rows + 18)));
    if (height === panelHeight) return;
    panelHeight = height;
    void OBR.action.setHeight(height).catch(error => { panelHeight = 0; console.warn("Could not resize tracker", error); });
  });
}

function positionPreview(x: number, y: number) {
  if (!dragPreview) return;
  dragPreview.style.left = x + 10 + "px";
  dragPreview.style.top = y - dragPreview.offsetHeight / 2 + "px";
}

function clearDragFeedback() {
  dragPreview?.remove(); dragPreview = null;
  list.querySelectorAll(".is-dragging, .drop-target").forEach(row => row.classList.remove("is-dragging", "drop-target"));
}
function markDropTarget(row: HTMLElement | null) {
  list.querySelectorAll(".drop-target").forEach(el => el.classList.remove("drop-target"));
  if (row && !row.classList.contains("is-dragging")) row.classList.add("drop-target");
}
function updateSelection(ids: string[] | undefined) {
  const next = new Set(ids ?? []);
  const added = [...next].filter(id => !selectedIds.has(id));
  selectedIds = next;
  pendingReveal = added.find(id => state.order.includes(id)) ?? added[0] ?? null;
  paintSelection();
}
function paintSelection() {
  for (const row of list.querySelectorAll<HTMLElement>("[data-combatant-id]")) {
    const id = row.dataset.combatantId!;
    row.classList.toggle("selected-token", selectedIds.has(id));
    if (pendingReveal === id) {
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      const bottom = top + row.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      pendingReveal = null;
    }
  }
}

function error(e: unknown) { status.textContent = e instanceof Error ? e.message : "Update failed"; }
cardSetting.onchange = () => {
  const desired = cardSetting.checked;
  cardSetting.disabled = true;
  void setTurnCardEnabled(desired).catch(e => { cardSetting.checked = cardEnabled; error(e); })
    .finally(() => { cardSetting.disabled = !gm; });
};
async function change(fn: (s: typeof state) => typeof state) {
  if (!gm || busy) return;
  busy = true;
  try {
    const latest = await readInitiativeState();
    const next = fn(latest);
    if (next !== latest) await saveInitiative(next);
    status.textContent = "";
  } catch (e) { error(e); }
  finally { busy = false; }
}
function button(text: string, title: string, fn: () => void) {
  const b = document.createElement("button");
  b.textContent = text; b.title = title; b.setAttribute("aria-label", title);
  b.addEventListener("click", fn); return b;
}
function render() {
  deferredRender = false;
  clearDragFeedback();
  dragged = null;
  roundButton.textContent = "R" + state.round;
  roundButton.setAttribute("aria-label", "Round " + state.round + ", edit round");
  roundButton.disabled = !gm;
  document.querySelector<HTMLButtonElement>("#round-reset")!.disabled = !gm;
  document.querySelector<HTMLButtonElement>("#end-combat")!.disabled = !gm || (!state.order.length && !active);
  next.disabled = !gm || !state.order.some(id => items.has(id));
  previous.disabled = !gm || !state.order.some(id => items.has(id));
  sort.disabled = !gm;
  list.replaceChildren();
  for (const id of state.order) {
    const item = items.get(id);
    if (!item || (!gm && !item.visible)) continue;
    const row = document.createElement("section");
    row.dataset.combatantId = id;
    row.className = "row" + (id === active ? " active" : "");
    {
      const handle = button("≡", "Drag to reorder", () => {});
      handle.draggable = true;
      handle.addEventListener("dragstart", e => {
        dragged = id; e.dataTransfer?.setData("text/plain", id);
        e.dataTransfer?.setDragImage(row, Math.min(30, row.offsetWidth / 2), row.offsetHeight / 2);
        requestAnimationFrame(() => { if (dragged === id) row.classList.add("is-dragging"); });
      });
      handle.addEventListener("dragend", () => {
        dragged = null; clearDragFeedback();
        if (deferredRender) render();
      });
      handle.addEventListener("pointerdown", e => {
        if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
        handle.setPointerCapture(e.pointerId);
        dragged = id;
        row.classList.add("is-dragging");
        dragPreview?.remove();
        dragPreview = row.cloneNode(true) as HTMLElement;
        dragPreview.className = "row drag-preview";
        dragPreview.setAttribute("aria-hidden", "true");
        dragPreview.inert = true;
        dragPreview.style.width = row.offsetWidth + "px";
        document.body.append(dragPreview);
        positionPreview(e.clientX, e.clientY);
      });
      handle.addEventListener("pointermove", e => {
        if ((e.pointerType !== "touch" && e.pointerType !== "pen") || dragged !== id) return;
        positionPreview(e.clientX, e.clientY);
        const listRect = list.getBoundingClientRect();
        const edgeZone = 36;
        if (e.clientY < listRect.top + edgeZone) list.scrollTop -= Math.max(4, (listRect.top + edgeZone - e.clientY) * 0.45);
        else if (e.clientY > listRect.bottom - edgeZone) list.scrollTop += Math.max(4, (e.clientY - (listRect.bottom - edgeZone)) * 0.45);
        markDropTarget(document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-combatant-id]") ?? null);
      });
      handle.addEventListener("pointerup", e => {
        if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-combatant-id]")?.dataset.combatantId;
        dragged = null; clearDragFeedback();
        if (deferredRender) render();
        if (!target || target === id || busy) return;
        busy = true;
        void reorderInitiative(id, target).catch(error).finally(() => { busy = false; });
      });
      handle.addEventListener("pointercancel", e => {
        if (e.pointerType === "touch" || e.pointerType === "pen") { dragged = null; clearDragFeedback(); }
      });
      handle.addEventListener("lostpointercapture", e => {
        if (e.pointerType === "touch" || e.pointerType === "pen") { dragged = null; clearDragFeedback(); }
      });
      row.append(handle);
      row.addEventListener("dragover", e => {
        if (dragged) { e.preventDefault(); markDropTarget(row); }
      });
      row.addEventListener("drop", e => {
        e.preventDefault();
        clearDragFeedback();
        if (dragged && !busy) {
          const from = dragged; dragged = null; busy = true;
          void reorderInitiative(from, id).catch(error).finally(() => { busy = false; });
        }
      });
    }
    const imageUrl = isImage(item) ? item.image.url : "";
    if (imageUrl) {
      const image = document.createElement("img"); image.src = imageUrl; image.alt = ""; row.append(image);
    } else {
      const fallback = document.createElement("span"); fallback.className = "avatar"; fallback.textContent = "◇"; row.append(fallback);
    }
    row.append(button(getTokenDisplayName(item), "Focus token", () => void focusInitiativeItem(id).catch(error)));
    const input = document.createElement("input");
    input.type = "number"; input.step = "any"; input.inputMode = "decimal";
    input.value = String(state.values[id] ?? 0);
    input.disabled = false; input.setAttribute("aria-label", "Initiative");
    input.addEventListener("focus", () => { editing = true; editingId = id; input.select(); });
    input.addEventListener("blur", () => {
      editing = false;
      editingId = null;
      const value = input.valueAsNumber;
      if (Number.isFinite(value) && value !== state.values[id]) {
        if (busy) { if (deferredRender) render(); return; }
        busy = true;
        void setInitiativeValue(id, value)
          .then(() => { status.textContent = ""; })
          .catch(error)
          .finally(() => { busy = false; if (deferredRender) render(); });
      } else {
        input.value = String(state.values[id] ?? 0);
        if (deferredRender) render();
      }
    });
    input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); });
    row.append(input);
    if (gm) row.append(button("⋯", "Combatant options", () => {
      confirming = confirming === id ? null : id; render();
    }));
    list.append(row);
    if (confirming === id && gm) {
      const confirm = document.createElement("aside");
      confirm.textContent = id === active ? "Remove active combatant? " : "Remove from initiative? ";
      confirm.append(button("Cancel", "Cancel", () => { confirming = null; render(); }),
        button("Set Turn", "Set active turn", () => {
          confirming = null;
          if (busy) return;
          busy = true;
          void setInitiativeTurn(id).catch(error).finally(() => { busy = false; render(); });
        }),
        button("↑", "Move up", () => { confirming = null; void change(s => moveCombatant(s, id, s.order.indexOf(id)-1)); render(); }),
        button("↓", "Move down", () => { confirming = null; void change(s => moveCombatant(s, id, s.order.indexOf(id)+1)); render(); }),
        button(id === active ? "Remove & Next" : "Remove", "Confirm removal", () => {
          confirming = null;
          void (async () => {
            if (id === active) {
              if (state.order.filter(x => items.has(x)).length === 1) {
                const { endTurn } = await import("./turn-state");
                await endTurn(id, true);
              } else await advanceInitiative();
            }
            await change(s => removeCombatant(s, id));
          })().catch(error);
          render();
        }));
      list.append(confirm);
    }
  }
  paintSelection();
  resizePanel();
}
function closeRoundControls() {
  roundControls.hidden = true;
  editing = false;
  render();
  resizePanel();
}
roundButton.onclick = () => {
  if (!gm) return;
  if (!roundControls.hidden) { closeRoundControls(); return; }
  roundInput.value = String(state.round);
  roundControls.hidden = false;
  resizePanel();
  editing = true;
  roundInput.focus(); roundInput.select();
};
function applyRound(round: number) {
  if (!Number.isSafeInteger(round) || round < 0) {
    status.textContent = "Enter a whole number of 0 or more."; return;
  }
  void change(s => setRound(s, round)).finally(closeRoundControls);
}
document.querySelector<HTMLButtonElement>("#round-save")!.onclick = () => applyRound(roundInput.valueAsNumber);
document.querySelector<HTMLButtonElement>("#round-reset")!.onclick = () => {
  menu.hidden = true; sort.setAttribute("aria-expanded", "false"); applyRound(0);
};
document.querySelector<HTMLButtonElement>("#round-cancel")!.onclick = closeRoundControls;
roundInput.addEventListener("keydown", e => {
  if (e.key === "Enter") applyRound(roundInput.valueAsNumber);
  if (e.key === "Escape") closeRoundControls();
});
const endCombatButton = document.querySelector<HTMLButtonElement>("#end-combat")!;
const endCombatOptions = document.querySelector<HTMLElement>("#end-combat-options")!;
const endCombatKeep = document.querySelector<HTMLButtonElement>("#end-combat-keep")!;
const endCombatClear = document.querySelector<HTMLButtonElement>("#end-combat-clear")!;
const endCombatCancel = document.querySelector<HTMLButtonElement>("#end-combat-cancel")!;
function hideEndCombatOptions() {
  endCombatOptions.hidden = true;
  endCombatButton.setAttribute("aria-expanded", "false");
}
function runEndCombat(clearList: boolean) {
  if (!gm || busy) return;
  hideEndCombatOptions();
  menu.hidden = true;
  sort.setAttribute("aria-expanded", "false");
  busy = true;
  void endCombat(clearList).catch(error).finally(() => { busy = false; render(); });
}
endCombatButton.onclick = () => {
  if (!gm || busy) return;
  endCombatOptions.hidden = !endCombatOptions.hidden;
  endCombatButton.setAttribute("aria-expanded", String(!endCombatOptions.hidden));
  resizePanel();
};
endCombatKeep.onclick = () => runEndCombat(false);
endCombatClear.onclick = () => runEndCombat(true);
endCombatCancel.onclick = () => { hideEndCombatOptions(); resizePanel(); };
sort.onclick = () => {
  menu.hidden = !menu.hidden;
  if (menu.hidden) hideEndCombatOptions();
  sort.setAttribute("aria-expanded", String(!menu.hidden));
  resizePanel();
};
for (const [selector, descending] of [["#desc", true], ["#asc", false]] as const) {
  document.querySelector<HTMLButtonElement>(selector)!.onclick = () => {
    menu.hidden = true; sort.setAttribute("aria-expanded", "false"); void change(s => sortInitiative(s, descending));
  };
}
next.onclick = () => {
  if (busy) return;
  busy = true; next.disabled = true;
  void advanceInitiative().catch(error).finally(() => { busy = false; render(); });
};
previous.onclick = () => {
  if (busy) return;
  busy = true; previous.disabled = true;
  void previousInitiative().catch(error).finally(() => { busy = false; render(); });
};
OBR.onReady(async () => {
  OBR.player.onChange(player => updateSelection(player.selection));
  void OBR.player.getSelection().then(updateSelection).catch(console.warn);
  const updatePanelLimit = async () => {
    const height = await OBR.viewport.getHeight();
    maxPanelHeight = Math.max(100, Math.min(440, height - 90));
    resizePanel();
  };
  void updatePanelLimit().catch(console.warn);
  window.addEventListener("resize", resizePanel);
  new ResizeObserver(resizePanel).observe(list);
  gm = await OBR.player.getRole() === "GM";
  const metadata = (m: Record<string, unknown>) => {
    cardEnabled = isTurnCardEnabled(m);
    cardSetting.checked = cardEnabled;
    cardSetting.disabled = !gm;
    state = readInitiative(m[INITIATIVE_KEY]);
    const turn = m[TURN_METADATA_KEY]; active = isActiveTurn(turn) ? turn.tokenId : null;
    if (editing && editingId && !state.order.includes(editingId)) {
      editing = false;
      editingId = null;
    }
    if (dragged || editing) deferredRender = true;
    else render();
  };
  OBR.scene.onMetadataChange(metadata);
  OBR.scene.items.onChange(list => {
    items = new Map(list.map(i => [i.id, i]));
    if (editing && editingId && !items.has(editingId)) {
      editing = false;
      editingId = null;
    }
    if (dragged || editing) deferredRender = true;
    else render();
  });
  const refreshScene = async () => {
    const [m, initial] = await Promise.all([OBR.scene.getMetadata(), OBR.scene.items.getItems()]);
    items = new Map(initial.map(i => [i.id, i]));
    metadata(m);
  };
  await refreshScene();
  OBR.broadcast.onMessage(INITIATIVE_SYNC_CHANNEL, event => {
    const data = event.data as { state?: unknown } | undefined;
    if (data?.state) {
      state = readInitiative(data.state);
      if (editing && editingId && !state.order.includes(editingId)) {
        editing = false;
        editingId = null;
      }
      if (dragged || editing) deferredRender = true;
      else render();
    }
    void refreshScene().catch(console.warn);
  });
  OBR.scene.onReadyChange(ready => {
    if (ready) void refreshScene().catch(console.warn);
  });
  document.addEventListener("click", e => {
    if (confirming && !(e.target as HTMLElement).closest(".row, aside")) { confirming = null; render(); }
  });
});
