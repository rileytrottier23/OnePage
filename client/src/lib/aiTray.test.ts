import { describe, it, expect, beforeEach } from "vitest";
import {
  trayReducer,
  emptyTray,
  visibleCards,
  taskBodyFor,
  aiErrorText,
  readViewMode,
  writeViewMode,
  VIEW_MODE_KEY,
  MAX_VISIBLE_CARDS,
  MAX_UNDO,
  type TrayCard,
} from "./aiTray";

const newCard = (id: string, extra: Partial<TrayCard> = {}): TrayCard =>
  ({ id, kind: "new", text: `task ${id}`, categoryId: null, today: false, ...extra }) as TrayCard;

describe("AI tray cards", () => {
  it("shows at most three cards and queues the rest", () => {
    const state = trayReducer(emptyTray, { type: "add", cards: ["a", "b", "c", "d"].map((id) => newCard(id)) });
    expect(MAX_VISIBLE_CARDS).toBe(3);
    expect(visibleCards(state).map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(state.cards).toHaveLength(4);
  });

  it("removes a card when it is accepted or skipped, and undo puts it back on top", () => {
    let state = trayReducer(emptyTray, { type: "add", cards: [newCard("a"), newCard("b")] });
    state = trayReducer(state, { type: "done", id: "a", undo: { kind: "delete", taskId: 7 } });
    state = trayReducer(state, { type: "done", id: "b", undo: { kind: "none" } });
    expect(state.cards).toEqual([]);
    expect(state.history.map((h) => h.card.id)).toEqual(["a", "b"]);

    state = trayReducer(state, { type: "undo" });
    expect(state.cards.map((c) => c.id)).toEqual(["b"]);
    state = trayReducer(state, { type: "undo" });
    expect(state.cards.map((c) => c.id)).toEqual(["a", "b"]);
    expect(state.history).toEqual([]);
    // Nothing left to undo: no change.
    expect(trayReducer(state, { type: "undo" })).toBe(state);
  });

  it("keeps only the most recent accepts for undo", () => {
    const ids = Array.from({ length: MAX_UNDO + 2 }, (_, i) => `c${i}`);
    let state = trayReducer(emptyTray, { type: "add", cards: ids.map((id) => newCard(id)) });
    for (const id of ids) state = trayReducer(state, { type: "done", id, undo: { kind: "none" } });
    expect(state.history).toHaveLength(MAX_UNDO);
    expect(state.history[0].card.id).toBe("c2");
  });

  it("ignores a done for a card that is gone", () => {
    const state = trayReducer(emptyTray, { type: "add", cards: [newCard("a")] });
    expect(trayReducer(state, { type: "done", id: "zzz", undo: { kind: "none" } })).toBe(state);
  });

  it("replaces an older next-step card for the same task", () => {
    const rewrite = (id: string, text: string): TrayCard => ({ id, kind: "rewrite", taskId: 4, oldText: "old", text });
    let state = trayReducer(emptyTray, { type: "add", cards: [rewrite("r1", "first")] });
    state = trayReducer(state, { type: "add", cards: [rewrite("r2", "second")] });
    expect(state.cards.map((c) => c.id)).toEqual(["r2"]);
  });

  it("clears every card and the undo history", () => {
    let state = trayReducer(emptyTray, { type: "add", cards: [newCard("a"), newCard("b")] });
    state = trayReducer(state, { type: "done", id: "a", undo: { kind: "none" } });
    expect(trayReducer(state, { type: "clear" })).toEqual(emptyTray);
  });
});

describe("taskBodyFor", () => {
  it("files a task in its category, in Today when asked", () => {
    expect(taskBodyFor(newCard("a", { text: "Call Sam", categoryId: 5, today: false }))).toEqual({
      text: "Call Sam",
      categoryId: 5,
      inTodaySection: false,
    });
    expect(taskBodyFor(newCard("a", { text: "Call Sam", categoryId: 5, today: true }))).toEqual({
      text: "Call Sam",
      categoryId: 5,
      inTodaySection: true,
    });
  });

  it("puts a task with no category in Today so it is never hidden", () => {
    expect(taskBodyFor(newCard("a", { text: "Buy milk", categoryId: null, today: false }))).toEqual({
      text: "Buy milk",
      inTodaySection: true,
    });
  });
});

describe("aiErrorText", () => {
  it("drops the status and the error code", () => {
    expect(aiErrorText(new Error("429: AI_QUOTA_EXCEEDED: You've used today's AI actions."))).toBe(
      "You've used today's AI actions.",
    );
    expect(aiErrorText(new Error("503: AI_SERVICE_DOWN: Try later."))).toBe("Try later.");
  });

  it("falls back to a plain message", () => {
    expect(aiErrorText(new Error("500: Something went wrong. Please try again"))).toBe(
      "Something went wrong. Please try again",
    );
    expect(aiErrorText("nope")).toBe("Something went wrong. Please try again");
  });
});

describe("view mode", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to the new view and remembers classic", () => {
    expect(readViewMode()).toBe("new");
    writeViewMode("classic");
    expect(localStorage.getItem(VIEW_MODE_KEY)).toBe("classic");
    expect(readViewMode()).toBe("classic");
    writeViewMode("new");
    expect(readViewMode()).toBe("new");
  });

  it("treats an unknown saved value as the new view", () => {
    localStorage.setItem(VIEW_MODE_KEY, "weird");
    expect(readViewMode()).toBe("new");
  });
});
