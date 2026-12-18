import type { Task } from "@shared/schema";

// Order inside a section: saved position, falling back to id.
// Must match the reorder route in server/routes.ts.
export function taskSortKey(task: Pick<Task, "id" | "position">): number {
  return task.position ?? task.id;
}

// Incomplete tasks first, then completed, each in saved order.
export function sortTasksForDisplay<T extends Pick<Task, "id" | "position" | "completed">>(tasks: T[]): T[] {
  const byOrder = (a: T, b: T) => taskSortKey(a) - taskSortKey(b) || a.id - b.id;
  return [
    ...tasks.filter((t) => !t.completed).sort(byOrder),
    ...tasks.filter((t) => t.completed).sort(byOrder),
  ];
}

// Window event that Header fires when the sidebar is collapsed or expanded,
// so Home can follow it without polling localStorage.
export const SIDEBAR_TOGGLE_EVENT = "onepage:sidebar-toggle";
