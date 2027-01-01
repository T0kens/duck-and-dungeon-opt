import OBR from "@owlbear-rodeo/sdk";
import type { Item } from "@owlbear-rodeo/sdk";
import { INITIATIVE_KEY, INITIATIVE_MEMBER_KEY, INITIATIVE_MEMBER_ID_KEY, addInitiativeCopies, readInitiative, addCombatant, setValue, moveCombatant, nextCombatant, resetCombat, type InitiativeState } from "./initiative-model";
import { activateTurn, readActiveTurn } from "./turn-state";
import { TURN_CARD_ENABLED_KEY, TURN_METADATA_KEY, ITEM_ACTIVE_KEY } from "./constants";

export async function requireGM() {
  if (await OBR.player.getRole() !== "GM") throw new Error("GM controls initiative");
}
export async function setTurnCardEnabled(enabled: boolean) {
  await requireGM();
  await OBR.scene.setMetadata({ [TURN_CARD_ENABLED_KEY]: enabled });
}
export async function readInitiativeState() {
  return readInitiative((await OBR.scene.getMetadata())[INITIATIVE_KEY]);
}
export async function saveInitiative(state: InitiativeState) {
  await requireGM();
  await saveSharedInitiative(state);
}
export const INITIATIVE_SYNC_CHANNEL = "duck-and-dungeon-opt/initiative-sync";

function broadcastInitiativeSync(state?: InitiativeState) {
  void OBR.broadcast.sendMessage(
    INITIATIVE_SYNC_CHANNEL,
    { type: "REFRESH", at: Date.now(), ...(state ? { state } : {}) },
    { destination: "ALL" }
  ).catch(() => undefined);
}

export async function saveSharedInitiative(state: InitiativeState) {
  const latest = await readInitiativeState();
  if (state.revision !== latest.revision + 1) throw new Error("Initiative changed. Please try again.");
  await OBR.scene.setMetadata({ [INITIATIVE_KEY]: state });
  broadcastInitiativeSync(state);
}
export async function setInitiativeValue(id: string, value: number) {
  if (!Number.isFinite(value)) return;
  const state = await readInitiativeState();
  if (!state.order.includes(id) || state.values[id] === value) return;
  const next = setValue(state, id, value);
  if (next !== state) await saveSharedInitiative(next);
}
// Reordering is shared and available to every participant.
export async function reorderInitiative(id: string, targetId: string) {
  const state = await readInitiativeState();
  const index = state.order.indexOf(targetId);
  if (index < 0 || id === targetId || !state.order.includes(id)) return;
  const next = moveCombatant(state, id, index);
  const latest = await readInitiativeState();
  if (latest.revision !== state.revision) throw new Error("Initiative changed. Please try again.");
  await OBR.scene.setMetadata({ [INITIATIVE_KEY]: next });
  broadcastInitiativeSync(next);
}
export async function addToInitiative(item: Item) {
  await addManyToInitiative([item]);
}
export async function advanceInitiative(endingTokenId?: string) {
  const [state, active, items] = await Promise.all([
    readInitiativeState(), readActiveTurn(), OBR.scene.items.getItems()
  ]);
  const live = new Map(items.map(item => [item.id, item]));
  const role = await OBR.player.getRole();
  // End Turn advances the currently displayed turn for any participant.
  // Token creators are often the GM even when a player controls the character.
  if (role !== "GM" && !endingTokenId) throw new Error("GM controls initiative");
  if (endingTokenId && active?.tokenId !== endingTokenId) return;
  const valid = { ...state, order: state.order.filter(id => live.has(id)) };
  const next = nextCombatant(valid, active?.tokenId ?? null);
  if (!next) return;
  if (next.state !== valid || valid.order.length !== state.order.length)
    await OBR.scene.setMetadata({ [INITIATIVE_KEY]: next.state });
  await activateTurn(live.get(next.id)!);
}
export async function setInitiativeTurn(id: string) {
  await requireGM();
  const [state, items] = await Promise.all([readInitiativeState(), OBR.scene.items.getItems([id])]);
  if (!state.order.includes(id) || !items[0]) throw new Error("Combatant is no longer in initiative.");
  await activateTurn(items[0]);
}
export async function previousInitiative() {
  await requireGM();
  const [state, active, items] = await Promise.all([
    readInitiativeState(), readActiveTurn(), OBR.scene.items.getItems()
  ]);
  const live = new Map(items.map(item => [item.id, item]));
  const order = state.order.filter(id => live.has(id));
  if (!order.length) return;
  const index = active ? order.indexOf(active.tokenId) : -1;
  const target = index <= 0 ? order.length - 1 : index - 1;
  if (index === 0 && state.round > 0) {
    await saveInitiative({ ...state, round: state.round - 1, revision: state.revision + 1 });
  }
  await activateTurn(live.get(order[target])!);
}
export async function focusInitiativeItem(id: string) {
  const items = await OBR.scene.items.getItems([id]);
  if (!items.length) return;
  const bounds = await OBR.scene.items.getItemBounds([id]);
  const [scale, width, height] = await Promise.all([
    OBR.viewport.getScale(), OBR.viewport.getWidth(), OBR.viewport.getHeight()
  ]);
  const w = width / scale, h = height / scale, center = bounds.center;
  await OBR.viewport.animateToBounds({ center, width: w, height: h,
    min: { x: center.x - w/2, y: center.y - h/2 },
    max: { x: center.x + w/2, y: center.y + h/2 } });
}
export async function openInitiative() {
  await OBR.popover.open({
    id: "com.duck-and-dungeon-opt/initiative-panel",
    url: new URL("initiative.html", window.location.href).toString(),
    width: 340, height: 150, anchorReference: "POSITION",
    anchorPosition: { left: 16, top: 110 },
    anchorOrigin: { horizontal: "LEFT", vertical: "TOP" },
    transformOrigin: { horizontal: "LEFT", vertical: "TOP" }
  });
}

export { INITIATIVE_MEMBER_KEY } from "./initiative-model";

export async function addManyToInitiative(items: Item[]) {
  const characters = items.filter(item => item.layer === "CHARACTER");
  if (!characters.length) {
    await OBR.notification.show("No Character tokens selected", "INFO");
    return;
  }
  const state = await readInitiativeState();
  let next = state;
  let addedCount = 0;
  for (const item of characters) {
    const updated = addCombatant(next, item.id);
    if (updated !== next) {
      next = updated;
      addedCount++;
    }
  }
  if (!addedCount) {
    await OBR.notification.show("Selected Character tokens are already in initiative", "INFO");
    return;
  }
  // A batch is one shared update.
  await saveSharedInitiative({ ...next, revision: state.revision + 1 });
  if (await OBR.player.getRole() === "GM") await syncInitiativeFlags();
  await OBR.notification.show(`Added ${addedCount} token${addedCount === 1 ? "" : "s"} to Initiative`, "SUCCESS");
}

let initiativeSync = Promise.resolve();
export function syncInitiativeFlags(): Promise<void> {
  const task = initiativeSync.catch(() => undefined).then(syncInitiativeItems);
  initiativeSync = task;
  return task;
}

async function syncInitiativeItems() {
  if (await OBR.player.getRole() !== "GM") return;
  let [state, items] = await Promise.all([readInitiativeState(), OBR.scene.items.getItems()]);
  const withCopies = addInitiativeCopies(state, items);
  const copiedIds = new Set(withCopies.order.filter(id => !state.order.includes(id)));
  if (withCopies !== state) {
    await saveInitiative(withCopies);
    state = withCopies;
  }
  const members = new Set(state.order);
  const changes = items.filter(item => members.has(item.id)
    ? item.metadata?.[INITIATIVE_MEMBER_KEY] !== true || item.metadata?.[INITIATIVE_MEMBER_ID_KEY] !== item.id
    : item.metadata?.[INITIATIVE_MEMBER_KEY] === true || item.metadata?.[INITIATIVE_MEMBER_ID_KEY] !== undefined);
  if (!changes.length) return;
  await OBR.scene.items.updateItems(changes.map(item => item.id), drafts => {
    for (const draft of drafts) {
      draft.metadata ??= {};
      if (members.has(draft.id)) {
        if (copiedIds.has(draft.id)) delete draft.metadata[ITEM_ACTIVE_KEY];
        draft.metadata[INITIATIVE_MEMBER_KEY] = true;
        draft.metadata[INITIATIVE_MEMBER_ID_KEY] = draft.id;
      } else {
        delete draft.metadata[INITIATIVE_MEMBER_KEY];
        delete draft.metadata[INITIATIVE_MEMBER_ID_KEY];
      }
    }
  });
}

export async function removeManyFromInitiative(ids: string[]) {
  await requireGM();
  const [state, active, items] = await Promise.all([
    readInitiativeState(), readActiveTurn(), OBR.scene.items.getItems()
  ]);
  const removed = new Set(ids);
  const order = state.order.filter(id => !removed.has(id));
  if (order.length === state.order.length) return;
  const values = Object.fromEntries(order.map(id => [id, state.values[id]]));
  let round = state.round;
  const activeIndex = active ? state.order.indexOf(active.tokenId) : -1;
  let successor: Item | undefined;
  if (activeIndex >= 0 && active && removed.has(active.tokenId) && order.length) {
    const live = new Map(items.map(item => [item.id, item]));
    for (let offset = 1; offset <= state.order.length; offset++) {
      const index = (activeIndex + offset) % state.order.length;
      const id = state.order[index];
      if (!removed.has(id) && live.has(id)) {
        successor = live.get(id);
        if (index <= activeIndex) round++;
        break;
      }
    }
  }
  await saveInitiative({ ...state, order, values, round, revision: state.revision + 1 });
  await syncInitiativeFlags();
  if (active && removed.has(active.tokenId)) {
    if (successor) await activateTurn(successor);
    else {
      const { endTurn } = await import("./turn-state");
      await endTurn(active.tokenId, true);
    }
  }
}

export async function endCombat(clearList = false) {
  await requireGM();
  if (clearList) {
    const state = await readInitiativeState();
    await saveInitiative(resetCombat(state));
    await syncInitiativeFlags();
  }
  await OBR.scene.setMetadata({ [TURN_METADATA_KEY]: null });
  broadcastInitiativeSync();
}
export async function confirmInitiativeRemoval(ids: string[]) {
  await requireGM();
  const url = new URL("initiative-remove.html", window.location.href);
  url.searchParams.set("ids", JSON.stringify(ids));
  await OBR.modal.open({ id: "com.duck-and-dungeon-opt/initiative-remove",
    url: url.toString(), width: 330, height: 150 });
}
