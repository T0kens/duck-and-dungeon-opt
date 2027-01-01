export const INITIATIVE_KEY = "com.duck-and-dungeon-opt/initiative";
export const INITIATIVE_MEMBER_KEY = "com.duck-and-dungeon-opt/initiative-member";
export const INITIATIVE_MEMBER_ID_KEY = "com.duck-and-dungeon-opt/initiative-member-id";
export interface InitiativeState {
  version: 1;
  round: number;
  order: string[];
  values: Record<string, number>;
  revision: number;
}
export function emptyInitiative(): InitiativeState {
  return { version: 1, round: 1, order: [], values: {}, revision: 0 };
}
export function readInitiative(value: unknown): InitiativeState {
  if (!value || typeof value !== "object") return emptyInitiative();
  const s = value as Partial<InitiativeState>;
  if (s.version !== 1 || !Array.isArray(s.order) || !s.values || typeof s.values !== "object") return emptyInitiative();
  const order = [...new Set(s.order.filter((id): id is string => typeof id === "string" && !!id))];
  const values: Record<string, number> = {};
  for (const id of order) values[id] = Number.isFinite(s.values[id]) ? s.values[id] : 0;
  return { version: 1, round: Number.isSafeInteger(s.round) && s.round! >= 0 ? s.round! : 1,
    order, values, revision: Number.isSafeInteger(s.revision) ? s.revision! : 0 };
}
export function setRound(s: InitiativeState, round: number): InitiativeState {
  if (!Number.isSafeInteger(round) || round < 0 || round === s.round) return s;
  return { ...s, round, revision: s.revision + 1 };
}
export function resetCombat(s: InitiativeState): InitiativeState {
  return { version: 1, round: 0, order: [], values: {}, revision: s.revision + 1 };
}
export function addCombatant(s: InitiativeState, id: string): InitiativeState {
  if (s.order.includes(id)) return s;
  return { ...s, order: [...s.order, id], values: { ...s.values, [id]: 0 }, revision: s.revision + 1 };
}
type InitiativeItem = { id: string; metadata?: Record<string, unknown> };

// Owlbear copies item metadata along with the item, but assigns a new ID.
export function findInitiativeCopies(s: InitiativeState, items: InitiativeItem[]): string[] {
  const members = new Set(s.order);
  return items.filter(item => {
    const origin = item.metadata?.[INITIATIVE_MEMBER_ID_KEY];
    return !members.has(item.id) && item.metadata?.[INITIATIVE_MEMBER_KEY] === true &&
      typeof origin === "string" && origin !== item.id && members.has(origin);
  }).map(item => item.id);
}

export function addInitiativeCopies(s: InitiativeState, items: InitiativeItem[]): InitiativeState {
  const copies = new Set(findInitiativeCopies(s, items));
  if (!copies.size) return s;
  const values = { ...s.values };
  for (const item of items) {
    if (!copies.has(item.id)) continue;
    const origin = item.metadata![INITIATIVE_MEMBER_ID_KEY] as string;
    values[item.id] = s.values[origin] ?? 0;
  }
  return { ...s, order: [...s.order, ...copies], values, revision: s.revision + 1 };
}
export function setValue(s: InitiativeState, id: string, value: number): InitiativeState {
  if (!s.order.includes(id) || !Number.isFinite(value)) return s;
  return { ...s, values: { ...s.values, [id]: value }, revision: s.revision + 1 };
}
export function removeCombatant(s: InitiativeState, id: string): InitiativeState {
  if (!s.order.includes(id)) return s;
  const values = { ...s.values }; delete values[id];
  return { ...s, order: s.order.filter(x => x !== id), values, revision: s.revision + 1 };
}
export function moveCombatant(s: InitiativeState, id: string, index: number): InitiativeState {
  if (!s.order.includes(id)) return s;
  const order = s.order.filter(x => x !== id);
  order.splice(Math.max(0, Math.min(order.length, index)), 0, id);
  return { ...s, order, revision: s.revision + 1 };
}
export function sortInitiative(s: InitiativeState, descending: boolean): InitiativeState {
  const order = [...s.order].sort((a,b) => (descending ? -1 : 1) * (s.values[a] - s.values[b]));
  return { ...s, order, revision: s.revision + 1 };
}
export function nextCombatant(s: InitiativeState, active: string | null) {
  if (!s.order.length) return null;
  const index = active ? s.order.indexOf(active) : -1;
  const wrap = index === s.order.length - 1;
  return { id: s.order[(index + 1) % s.order.length],
    state: s.round === 0 ? { ...s, round: 1, revision: s.revision + 1 }
      : wrap ? { ...s, round: s.round + 1, revision: s.revision + 1 } : s };
}
