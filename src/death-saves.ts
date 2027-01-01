export interface DeathSaves {
  successes: number;
  failures: number;
  lastRoll?: number;
}

export function isDeathSaves(value: unknown): value is DeathSaves {
  if (!value || typeof value !== "object") return false;
  const d = value as DeathSaves;
  const count = (n: number) => Number.isInteger(n) && n >= 0 && n <= 3;
  return count(d.successes) && count(d.failures) &&
    (d.lastRoll === undefined || (Number.isInteger(d.lastRoll) && d.lastRoll >= 1 && d.lastRoll <= 20));
}

export function resolveDeathSave(previous: DeathSaves, roll: number) {
  if (!isDeathSaves(previous) || !Number.isInteger(roll) || roll < 1 || roll > 20)
    throw new RangeError("Invalid death save");
  if (previous.successes >= 3 || previous.failures >= 3)
    throw new Error("Death saves have already ended");
  if (roll === 20) return { saves: { successes: 0, failures: 0 }, recover: true };
  return {
    saves: {
      successes: Math.min(3, previous.successes + (roll >= 10 ? 1 : 0)),
      failures: Math.min(3, previous.failures + (roll === 1 ? 2 : roll < 10 ? 1 : 0)),
      lastRoll: roll
    },
    recover: false
  };
}
