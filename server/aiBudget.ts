import { storage } from "./storage";

// Daily AI budget for the AI features (brain dump, next step, plan, review).
// The monthly insights report keeps its own 10-a-day cap in routes.ts.
export const AI_DAILY_UNITS = 25;

export const AI_ACTION_COST = {
  small: 1, // brain dump, next step, command bar
  plan: 3, // morning plan
  review: 3, // weekly review
} as const;

export type AiAction = keyof typeof AI_ACTION_COST;

// The day a request counts against. UTC for now; per-user time zones come later.
export function aiDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function takeAiUnits(
  userId: number,
  action: AiAction,
  now: Date = new Date(),
): Promise<{ ok: boolean; remaining: number }> {
  const total = await storage.addAiUnits(userId, aiDayKey(now), AI_ACTION_COST[action], AI_DAILY_UNITS);
  if (total === null) return { ok: false, remaining: 0 };
  return { ok: true, remaining: AI_DAILY_UNITS - total };
}
