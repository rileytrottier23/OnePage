import { useEffect, useState } from "react";

// Cards the AI proposes in the tray above Today. Nothing is saved until the
// user accepts a card.
export type TrayCard =
  | { id: string; kind: "new"; text: string; categoryId: number | null; today: boolean }
  | { id: string; kind: "rewrite"; taskId: number; oldText: string; text: string };

// How to take back an accepted card.
export type TrayUndo =
  | { kind: "none" }
  | { kind: "delete"; taskId: number }
  | { kind: "restore"; taskId: number; text: string };

export type TrayState = {
  cards: TrayCard[];
  history: { card: TrayCard; undo: TrayUndo }[];
};

export type TrayAction =
  | { type: "add"; cards: TrayCard[] }
  | { type: "done"; id: string; undo: TrayUndo }
  | { type: "undo" }
  | { type: "clear" };

export const MAX_VISIBLE_CARDS = 3;
// Only recent accepts can be undone, so undo never reaches a task edited long ago.
export const MAX_UNDO = 10;
export const emptyTray: TrayState = { cards: [], history: [] };

export function trayReducer(state: TrayState, action: TrayAction): TrayState {
  switch (action.type) {
    case "add": {
      const rewritten = new Set(action.cards.flatMap((c) => (c.kind === "rewrite" ? [c.taskId] : [])));
      const kept = state.cards.filter((c) => !(c.kind === "rewrite" && rewritten.has(c.taskId)));
      return { ...state, cards: [...action.cards.filter((c) => c.kind === "rewrite"), ...kept, ...action.cards.filter((c) => c.kind === "new")] };
    }
    case "done": {
      const card = state.cards.find((c) => c.id === action.id);
      if (!card) return state;
      return {
        cards: state.cards.filter((c) => c.id !== action.id),
        history: [...state.history, { card, undo: action.undo }].slice(-MAX_UNDO),
      };
    }
    case "undo": {
      const last = state.history[state.history.length - 1];
      if (!last) return state;
      return { cards: [last.card, ...state.cards], history: state.history.slice(0, -1) };
    }
    case "clear":
      return emptyTray;
  }
}

export function visibleCards(state: TrayState): TrayCard[] {
  return state.cards.slice(0, MAX_VISIBLE_CARDS);
}

// Body for POST /api/tasks. A task with no category goes to Today, because a
// task with neither would not show anywhere on the page.
export function taskBodyFor(card: Extract<TrayCard, { kind: "new" }>) {
  if (card.categoryId === null) return { text: card.text, inTodaySection: true };
  return { text: card.text, categoryId: card.categoryId, inTodaySection: card.today };
}

const FALLBACK_ERROR = "Something went wrong. Please try again";

// apiRequest throws "<status>: <message>"; AI messages also start with a code.
export function aiErrorText(err: unknown): string {
  if (!(err instanceof Error)) return FALLBACK_ERROR;
  const text = err.message.replace(/^\d{3}:\s*/, "").replace(/^AI_[A-Z_]+:\s*/, "").trim();
  return text || FALLBACK_ERROR;
}

// Asks the tray for a next step on one task (fired from a task's menu).
export const NEXT_STEP_EVENT = "onepage:next-step";

export function requestNextStep(taskId: number) {
  window.dispatchEvent(new CustomEvent(NEXT_STEP_EVENT, { detail: { taskId } }));
}

// Classic view hides the AI tray and the AI menu items, so the app looks and
// works as it did before.
export type ViewMode = "new" | "classic";
export const VIEW_MODE_KEY = "onepage-view";
const VIEW_MODE_EVENT = "onepage:view-mode";

export function readViewMode(): ViewMode {
  return localStorage.getItem(VIEW_MODE_KEY) === "classic" ? "classic" : "new";
}

export function writeViewMode(mode: ViewMode) {
  localStorage.setItem(VIEW_MODE_KEY, mode);
  window.dispatchEvent(new Event(VIEW_MODE_EVENT));
}

export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>(readViewMode);
  useEffect(() => {
    const sync = () => setMode(readViewMode());
    window.addEventListener(VIEW_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(VIEW_MODE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return [mode, writeViewMode];
}
