import OBR from "@owlbear-rodeo/sdk";
import type { Item } from "@owlbear-rodeo/sdk";
import { toPlainData } from "./overlay-item-comparison";

let cachedMetadata: Record<string, unknown> | null = null;
let offMetadata: (() => void) | undefined;
let cachedLocalItems: Item[] | null = null;
let offLocalItems: (() => void) | undefined;
let cachedDpi: number | undefined;
let offGrid: (() => void) | undefined;
let cachedRole: "GM" | "PLAYER" | null = null;

export async function getCachedMetadata(): Promise<Record<string, unknown>> {
  if (cachedMetadata === null) {
    cachedMetadata = toPlainData(await OBR.scene.getMetadata());
    offMetadata = OBR.scene.onMetadataChange(meta => {
      cachedMetadata = toPlainData(meta);
    });
  }
  return cachedMetadata;
}

export async function getCachedLocalItems(): Promise<Item[]> {
  if (cachedLocalItems === null) {
    cachedLocalItems = toPlainData(await OBR.scene.local.getItems());
    offLocalItems = OBR.scene.local.onChange(items => {
      cachedLocalItems = toPlainData(items);
    });
  }
  return cachedLocalItems;
}

export function patchCachedLocalItems(removals: string[], updates: Map<string, Item>, additions: Item[]): void {
  if (!cachedLocalItems) return;
  const removed = removals.length ? new Set(removals) : null;
  let next = removed ? cachedLocalItems.filter(item => !removed.has(item.id)) : cachedLocalItems;
  if (updates.size) next = next.map(item => updates.get(item.id) ?? item);
  if (additions.length) {
    const existingIds = new Set(next.map(item => item.id));
    const fresh = additions.filter(item => !existingIds.has(item.id));
    if (fresh.length) next = [...next, ...fresh];
  }
  cachedLocalItems = next;
}

export async function applyLocalDiff(
  existing: Map<string, Item>,
  wanted: Set<string>,
  replacements: Set<string>,
  updates: Array<{ old: Item; next: Item }>,
  additions: Item[]
): Promise<void> {
  const removals = [...existing.keys()].filter(id => !wanted.has(id) || replacements.has(id));
  if (removals.length) {
    await OBR.scene.local.deleteItems(removals);
  }
  const updatedById = new Map<string, Item>();
  if (updates.length) {
    const nextById = new Map(updates.map(({ next }) => [next.id, next]));
    await OBR.scene.local.updateItems(updates.map(({ old }) => old), drafts => {
      for (const draft of drafts) {
        const next = nextById.get(draft.id);
        if (next) {
          Object.assign(draft as unknown as Item, next);
          updatedById.set(draft.id, next);
        }
      }
    });
  }
  if (additions.length) {
    await OBR.scene.local.addItems(additions);
  }
  if (removals.length || updatedById.size || additions.length) {
    patchCachedLocalItems(removals, updatedById, additions);
  }
}

export async function getCachedDpi(): Promise<number> {
  if (cachedDpi === undefined) {
    cachedDpi = await OBR.scene.grid.getDpi();
    offGrid = OBR.scene.grid.onChange(grid => {
      cachedDpi = grid.dpi;
    });
  }
  return cachedDpi;
}

export async function getCachedRole(): Promise<"GM" | "PLAYER"> {
  if (cachedRole === null) cachedRole = await OBR.player.getRole();
  return cachedRole;
}

export function resetSceneCache(): void {
  offMetadata?.();
  offLocalItems?.();
  offGrid?.();
  offMetadata = undefined;
  offLocalItems = undefined;
  offGrid = undefined;
  cachedMetadata = null;
  cachedLocalItems = null;
  cachedDpi = undefined;
  cachedRole = null;
}
