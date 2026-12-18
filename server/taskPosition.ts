import type { Task } from "@shared/schema";

// A saved position only means something inside its own section and parent.
// True when an update moves the task somewhere else, so its position is cleared
// and it sorts by id in the new place.
export function movesTaskElsewhere(
  current: Pick<Task, "inTodaySection" | "categoryId" | "parentTaskId">,
  updates: Partial<Pick<Task, "inTodaySection" | "categoryId" | "parentTaskId">>,
): boolean {
  return (
    (updates.inTodaySection !== undefined && updates.inTodaySection !== current.inTodaySection) ||
    (updates.categoryId !== undefined && (updates.categoryId ?? null) !== (current.categoryId ?? null)) ||
    (updates.parentTaskId !== undefined && (updates.parentTaskId ?? null) !== (current.parentTaskId ?? null))
  );
}
