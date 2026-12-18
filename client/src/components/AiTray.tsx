import { useEffect, useReducer, useRef, useState, KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, Loader2, Undo2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Category, MAX_BRAIN_DUMP_LENGTH } from "@shared/schema";
import {
  trayReducer,
  emptyTray,
  visibleCards,
  taskBodyFor,
  aiErrorText,
  NEXT_STEP_EVENT,
  type TrayCard,
  type TrayUndo,
} from "@/lib/aiTray";

let nextCardId = 0;
const cardId = () => `card-${++nextCardId}`;

// Brain dump and next step. Claude proposes cards; nothing is saved until the
// user accepts one. Ctrl+Enter sends, Enter adds the top card, Esc skips it,
// Ctrl+Z takes back the last one.
export default function AiTray({ onSwitchToClassic }: { onSwitchToClassic: () => void }) {
  const [state, dispatch] = useReducer(trayReducer, emptyTray);
  const [text, setText] = useState("");
  // Count of AI calls running, so one finishing doesn't unlock the other.
  const [pending, setPending] = useState(0);
  const busy = pending > 0;
  // Cards being saved: a second Enter or click on the same card does nothing.
  const savingRef = useRef(new Set<string>());
  const [saving, setSaving] = useState<string[]>([]);
  const sectionRef = useRef<HTMLElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  // Keep focus in the tray so Enter, Escape and Ctrl+Z keep working.
  const keepFocus = () => setTimeout(() => (cardsRef.current ?? sectionRef.current)?.focus(), 0);
  const { data: categories = [] } = useQuery<Category[]>({ queryKey: ["/api/categories"] });
  const cards = visibleCards(state);

  const refreshTasks = () => queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });

  const sendBrainDump = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setPending((n) => n + 1);
    setError(null);
    try {
      const res = await apiRequest("POST", "/api/ai/brain-dump", { text: value });
      const body: { tasks: { text: string; categoryId: number | null; today: boolean }[]; remaining: number } =
        await res.json();
      setRemaining(body.remaining);
      if (body.tasks.length === 0) {
        setError("I didn't find any tasks in that.");
      } else {
        dispatch({ type: "add", cards: body.tasks.map((t) => ({ id: cardId(), kind: "new", ...t })) });
        setText("");
        setTimeout(() => cardsRef.current?.focus(), 0);
      }
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setPending((n) => n - 1);
    }
  };

  // A task's menu asks for a next step through a window event.
  useEffect(() => {
    const onNextStep = async (event: Event) => {
      const taskId = (event as CustomEvent<{ taskId: number }>).detail?.taskId;
      if (typeof taskId !== "number") return;
      setPending((n) => n + 1);
      setError(null);
      try {
        const res = await apiRequest("POST", "/api/ai/next-step", { taskId });
        const body: { taskId: number; oldText: string; text: string; remaining: number } = await res.json();
        const oldText = body.oldText;
        setRemaining(body.remaining);
        if (body.text === oldText) {
          setError("That task is already a clear next step.");
        } else {
          dispatch({ type: "add", cards: [{ id: cardId(), kind: "rewrite", taskId, oldText, text: body.text }] });
          setTimeout(() => cardsRef.current?.focus(), 0);
        }
      } catch (err) {
        setError(aiErrorText(err));
      } finally {
        setPending((n) => n - 1);
      }
    };
    window.addEventListener(NEXT_STEP_EVENT, onNextStep);
    return () => window.removeEventListener(NEXT_STEP_EVENT, onNextStep);
  }, []);

  const accept = async (card: TrayCard) => {
    if (savingRef.current.has(card.id)) return;
    savingRef.current.add(card.id);
    setSaving([...savingRef.current]);
    setError(null);
    try {
      let undo: TrayUndo;
      if (card.kind === "new") {
        const res = await apiRequest("POST", "/api/tasks", taskBodyFor(card));
        const created: { id: number } = await res.json();
        undo = { kind: "delete", taskId: created.id };
      } else {
        await apiRequest("PATCH", `/api/tasks/${card.taskId}`, { text: card.text });
        undo = { kind: "restore", taskId: card.taskId, text: card.oldText };
      }
      dispatch({ type: "done", id: card.id, undo });
      refreshTasks();
      keepFocus();
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      savingRef.current.delete(card.id);
      setSaving([...savingRef.current]);
    }
  };

  const skip = (card: TrayCard) => {
    if (savingRef.current.has(card.id)) return;
    dispatch({ type: "done", id: card.id, undo: { kind: "none" } });
    keepFocus();
  };

  const undoLast = async () => {
    const last = state.history[state.history.length - 1];
    if (!last) return;
    setError(null);
    try {
      if (last.undo.kind === "delete") await apiRequest("DELETE", `/api/tasks/${last.undo.taskId}`);
      if (last.undo.kind === "restore") {
        await apiRequest("PATCH", `/api/tasks/${last.undo.taskId}`, { text: last.undo.text });
      }
      dispatch({ type: "undo" });
      if (last.undo.kind !== "none") refreshTasks();
      keepFocus();
    } catch (err) {
      setError(aiErrorText(err));
    }
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      sendBrainDump();
    }
  };

  // On the tray itself or its card list (not in the text box or on a button):
  // Enter adds the top card, Escape skips it, Ctrl+Z undoes.
  const onTrayKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target !== sectionRef.current && target !== cardsRef.current) return;
    const top = cards[0];
    if (e.key === "Enter" && top) {
      e.preventDefault();
      accept(top);
    } else if (e.key === "Escape" && top) {
      e.preventDefault();
      skip(top);
    } else if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey) && state.history.length > 0) {
      e.preventDefault();
      undoLast();
    }
  };

  const categoryName = (id: number | null) => categories.find((c) => c.id === id)?.name;

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      onKeyDown={onTrayKeyDown}
      className="mb-6 category-container p-4 outline-none"
      aria-label="AI tray"
    >
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-sm font-semibold flex items-center gap-1.5 text-muted-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          Brain dump
        </h2>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {remaining !== null && <span>{remaining} AI actions left today</span>}
          <button className="hover:text-primary underline-offset-2 hover:underline" onClick={onSwitchToClassic}>
            Classic view
          </button>
        </div>
      </div>

      <textarea
        className="add-task-input w-full px-3 py-2 text-foreground resize-none"
        rows={2}
        maxLength={MAX_BRAIN_DUMP_LENGTH}
        placeholder="Type everything on your mind. Ctrl+Enter turns it into tasks."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onInputKeyDown}
        disabled={busy}
        aria-label="Brain dump"
      />

      <div className="flex items-center gap-2 mt-2 min-h-6">
        {busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Working" />}
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        {state.history.length > 0 && (
          <Button variant="ghost" size="sm" className="ml-auto h-6 text-xs" onClick={undoLast}>
            <Undo2 className="h-3 w-3 mr-1" />
            Undo
          </Button>
        )}
      </div>

      {cards.length > 0 && (
        <div
          ref={cardsRef}
          tabIndex={0}
          role="group"
          aria-label="Suggested tasks"
          aria-describedby="ai-tray-keys"
          className="mt-2 space-y-2 outline-none focus-visible:ring-1 focus-visible:ring-primary rounded-md"
        >
          <p id="ai-tray-keys" className="text-xs text-muted-foreground">
            Enter adds the first card, Esc skips it, Ctrl+Z undoes.
          </p>
          {cards.map((card) => (
            <div key={card.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
              <div className="flex-1 min-w-0">
                {card.kind === "rewrite" && (
                  <p className="text-xs text-muted-foreground line-through truncate">{card.oldText}</p>
                )}
                <p className="text-sm truncate">{card.text}</p>
                {card.kind === "new" && (
                  <p className="text-xs text-muted-foreground">
                    {card.categoryId === null || card.today ? "Today" : categoryName(card.categoryId)}
                    {card.categoryId !== null && card.today && ` · ${categoryName(card.categoryId) ?? ""}`}
                  </p>
                )}
              </div>
              <Button size="sm" className="h-7" onClick={() => accept(card)} disabled={saving.includes(card.id)}>
                {card.kind === "rewrite" ? "Use" : "Add"}
              </Button>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => skip(card)} disabled={saving.includes(card.id)}>
                Skip
              </Button>
            </div>
          ))}
          {state.cards.length > cards.length && (
            <p className="text-xs text-muted-foreground">{state.cards.length - cards.length} more after these</p>
          )}
        </div>
      )}
    </section>
  );
}
