import { describe, it, expect } from "vitest";
import { sortTasksForDisplay, taskSortKey } from "./taskOrder";

const t = (id: number, position: number | null, completed = false) => ({ id, position, completed });

describe("task display order", () => {
  it("uses the saved position, falling back to id", () => {
    expect(taskSortKey(t(12, null))).toBe(12);
    expect(taskSortKey(t(12, 3))).toBe(3);
  });

  it("puts incomplete tasks first, each group in saved order", () => {
    const sorted = sortTasksForDisplay([t(10, 12), t(11, null, true), t(12, 10), t(13, null), t(9, 20, true)]);
    expect(sorted.map((x) => x.id)).toEqual([12, 10, 13, 11, 9]);
  });

  it("keeps the old id order when nothing has been reordered", () => {
    const sorted = sortTasksForDisplay([t(3, null), t(1, null), t(2, null)]);
    expect(sorted.map((x) => x.id)).toEqual([1, 2, 3]);
  });
});
