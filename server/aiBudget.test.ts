import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockStorage } = vi.hoisted(() => ({
  mockStorage: { addAiUnits: vi.fn() },
}));

vi.mock("./storage.js", () => ({ storage: mockStorage }));

import { AI_DAILY_UNITS, AI_ACTION_COST, aiDayKey, takeAiUnits } from "./aiBudget.js";

describe("AI daily budget", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows 25 units a day, and plans and reviews cost 3", () => {
    expect(AI_DAILY_UNITS).toBe(25);
    expect(AI_ACTION_COST.small).toBe(1);
    expect(AI_ACTION_COST.plan).toBe(3);
    expect(AI_ACTION_COST.review).toBe(3);
  });

  it("keys the day by UTC date by default", () => {
    expect(aiDayKey(new Date("2026-12-16T23:30:00Z"))).toBe("2026-12-16");
    expect(aiDayKey()).toBe(new Date().toISOString().slice(0, 10));
  });

  it("takes units for the user and reports what is left", async () => {
    mockStorage.addAiUnits.mockResolvedValue(4);
    const result = await takeAiUnits(7, "plan", new Date("2026-12-16T10:00:00Z"));
    expect(mockStorage.addAiUnits).toHaveBeenCalledWith(7, "2026-12-16", 3, 25);
    expect(result).toEqual({ ok: true, remaining: 21 });
  });

  it("refuses when the day's budget would be exceeded", async () => {
    mockStorage.addAiUnits.mockResolvedValue(null);
    const result = await takeAiUnits(7, "small", new Date("2026-12-16T10:00:00Z"));
    expect(result).toEqual({ ok: false, remaining: 0 });
  });
});

describe("AI daily budget edge cases", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows a request that lands exactly on the limit", async () => {
    mockStorage.addAiUnits.mockResolvedValue(25);
    const result = await takeAiUnits(7, "review", new Date("2026-12-16T10:00:00Z"));
    expect(result).toEqual({ ok: true, remaining: 0 });
  });
});
