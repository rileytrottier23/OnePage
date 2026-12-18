import { describe, it, expect } from "vitest";
import { movesTaskElsewhere } from "./taskPosition";

const current = { inTodaySection: false, categoryId: 5, parentTaskId: null };

describe("movesTaskElsewhere", () => {
  it("is false for edits that keep the task in place", () => {
    expect(movesTaskElsewhere(current, {})).toBe(false);
    expect(movesTaskElsewhere(current, { categoryId: 5, inTodaySection: false, parentTaskId: null })).toBe(false);
  });

  it("is true when the task moves to Today or back", () => {
    expect(movesTaskElsewhere(current, { inTodaySection: true })).toBe(true);
    expect(movesTaskElsewhere({ ...current, inTodaySection: true }, { inTodaySection: false })).toBe(true);
  });

  it("is true when the category or parent changes", () => {
    expect(movesTaskElsewhere(current, { categoryId: 6 })).toBe(true);
    expect(movesTaskElsewhere(current, { categoryId: null })).toBe(true);
    expect(movesTaskElsewhere(current, { parentTaskId: 10 })).toBe(true);
  });
});
