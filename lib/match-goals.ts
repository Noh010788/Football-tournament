export type GoalSide = "home" | "away";

export type GoalEntry = { side: GoalSide; playerId: string; goals: number };
export type GoalScorer = GoalEntry & { name: string };

export function readGoalEntries(input: unknown): GoalEntry[] | null {
  if (!Array.isArray(input) || input.length > 198) return null;
  const entries: GoalEntry[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || (item.side !== "home" && item.side !== "away") ||
      typeof item.playerId !== "string" || !item.playerId || item.playerId.length > 128 ||
      !Number.isInteger(item.goals) || item.goals < 1 || item.goals > 99) return null;
    const key = `${item.side}:${item.playerId}`;
    if (seen.has(key)) return null;
    seen.add(key);
    entries.push({ side: item.side, playerId: item.playerId, goals: item.goals });
  }
  return entries;
}
