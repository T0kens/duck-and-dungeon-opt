import type { PlayerCondition } from "./constants.ts";

export const STANDARD_CONDITIONS: PlayerCondition[] = [
  ["blinded", "Blinded", "#9aa6b2", "🙈"],
  ["charmed", "Charmed", "#e879a8", "💗"],
  ["deafened", "Deafened", "#8b9bb0", "🔇"],
  ["exhaustion", "Exhaustion", "#d69b52", "🥱"],
  ["frightened", "Frightened", "#a78bfa", "😨"],
  ["grappled", "Grappled", "#e59b63", "🤝"],
  ["incapacitated", "Incapacitated", "#b0a7a0", "🚫"],
  ["invisible", "Invisible", "#7dd3fc", "👻"],
  ["paralyzed", "Paralyzed", "#d6a6ef", "⚡"],
  ["petrified", "Petrified", "#a7a7a7", "🗿"],
  ["poisoned", "Poisoned", "#4ade80", "☠️"],
  ["prone", "Prone", "#a87950", "⬇️"],
  ["restrained", "Restrained", "#f87171", "⛓️"],
  ["stunned", "Stunned", "#facc15", "💫"],
  ["unconscious", "Unconscious", "#8295b5", "😵"]
].map(([id, name, color, icon]) => ({
  id: String(id),
  name: String(name),
  color: String(color),
  icon: String(icon)
}));

/** Normalize a stored condition against live scene-level custom/standard icon and color overrides. */
export function normalizeCondition(
  condition: PlayerCondition,
  custom: PlayerCondition[],
  standardColors: Record<string, string>,
  standardIcons: Record<string, string>
): PlayerCondition {
  const base = STANDARD_CONDITIONS.find(entry => entry.id === condition.id);
  if (base) {
    return {
      ...condition,
      name: base.name,
      icon: standardIcons[base.id]?.trim() || base.icon,
      color: standardColors[base.id] || base.color
    };
  }
  const customCondition = custom.find(entry => entry.id === condition.id);
  return {
    ...condition,
    icon: customCondition?.icon?.trim() || condition.icon?.trim() || "⭐",
    color: customCondition?.color || condition.color
  };
}
