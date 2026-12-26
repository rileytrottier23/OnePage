# OnePage roadmap

Planned Dec 16, 2026. `SPEC.md` holds the decisions and what the app does now; `PROGRESS.md` holds where the build stands. If they disagree with this file, follow them.

OnePage's AI helps you keep the list short instead of adding more to it. Every AI change is a suggestion you accept or skip with one key, and anything it does can be undone.

## Features

### 1. Brain dump

Paste or type a messy paragraph, like notes from a call. Claude splits it into tasks, puts each in one of your existing categories, flags likely Today items and spots duplicates of tasks you already have. You see a preview and press Enter to accept.

Why: quick capture is already OnePage's strength, and this makes it work for unstructured text.

Build: `POST /api/ai/brain-dump` in a new `server/ai/` folder, using tool use with a strict schema (text, category id, Today flag, duplicate-of id), checked with zod. Haiku 5.5.

### 2. Next step

Select a vague task ("sort out taxes") and press `n`. Claude rewrites it as the first physical action ("Find last year's tax slips in email") and keeps the original on hover.

Why: vague tasks are the ones that sit untouched.

Build: `POST /api/ai/next-step`, one task in, one line out. Haiku 5.5.

### 3. Morning plan

On the first open of the day, a tray suggests 3 to 5 tasks for Today with a short reason for each (it's been waiting 3 weeks, it repeats today, it was in Today yesterday). The count matches how much you usually finish. Accept all or one at a time.

Why: a daily planning routine in about 30 seconds, on the same screen.

Build: daily stats from `completedAt`, `POST /api/ai/plan-day`, cached per user per day. Sonnet 5.5.

### 4. Command bar (Ctrl+K)

Type plain English: "move all errands to Today", "rename Errands to Weekend", "what did I finish for ReflectAI in November". Claude maps it to a fixed set of operations (add, complete, move, rename, archive, set bucket) and shows the change before anything happens. Questions get a short answer.

Why: bulk edits in one line, and a preview means nothing changes by surprise.

Build: `cmdk` is already installed. Server-side tool use limited to that operation list. Every applied batch goes into an `action_log` table so Ctrl+Z undoes it.

### 5. Rot check

Once a week, tasks untouched for 21 days or more come up in a short triage. For each one Claude suggests do today, shrink to a next step, move to Someday or drop, and you press 1 to 4.

Why: it's what keeps the list on one screen.

Build: needs an `updatedAt` column. `POST /api/ai/triage`, Haiku 5.5, shown as cards in the tray.

### 6. Weekly review (replaces the monthly report)

A Sunday summary of what you finished, what you dropped and what keeps getting skipped, with 2 or 3 buttons that act on it (archive these, move those to Today). Old monthly reports stay readable.

Why: a monthly look-back comes too late to change anything.

Build: reuse the insights plumbing but return JSON that React renders, so new reports stop using raw HTML.

### 7. OnePage for your agents (MCP)

A small MCP server at `/mcp` with a personal token, so Claude (Duet, Code or the app) can list, add and complete your tasks.

Why: you already run agents across your tools, and they'd have one place to put follow-ups.

Build: the MCP TypeScript SDK over streamable HTTP in the same Express app, hashed tokens in a new table, user-scoping tests.

Features 3 and 5 need soft time buckets: each task is Today, This week or Someday. No dates and no calendar.

## UI and UX direction

Keep one screen and the dark theme.

- The header shrinks to the logo, a Ctrl+K hint and your avatar. Archive, Repeating and Reviews move into one slide-over drawer; About and Contact leave the signed-in header.
- An AI tray sits above Today with at most 3 cards at a time, each with Accept (Enter) and Skip (Esc). Nothing Claude proposes touches your list until you accept it.
- One accent colour is used only for AI suggestions, so you can always tell what Claude proposed from what you wrote.
- Keyboard shortcuts: j/k to move, x to complete, t for Today, s for Someday, n for next step, Ctrl+Z to undo.
- Categories become a 2 or 3 column grid on wide screens so more fits without scrolling. Someday collapses to a count.
- DESIGN.md gets written from the real code first, and changes are made against it.

## Phases

| Phase | What ships | Main files | Checks | Size |
| --- | --- | --- | --- | --- |
| 0. Foundations | PRD and SPEC.md update; DESIGN.md; `position`, `updatedAt`, `bucket` and user time zone columns; reorder fix; daily jobs in your time zone; one AI budget in the database; `server/ai/` module with structured outputs; `ai_proposals` and `action_log` tables; remove the 500 ms polling; fix the category lookups | `shared/schema.ts`, `server/storage.ts`, `server/routes.ts`, `server/ai/`, `Home.tsx`, SPEC.md, DESIGN.md | Schema change shown to Riley before `db:push`; tests for reorder, time zones, budget surviving a restart, user scoping on new tables | M |
| 1. Capture and shrink | Brain dump, Next step, AI tray, undo, accent colour, shortcuts, smaller header and drawer | `AiTray.tsx`, `BrainDump.tsx`, keyboard hook, `server/ai/brainDump.ts`, `nextStep.ts` | Unit tests with a mocked Claude; about 20 sample brain dumps checked against expected splits; browser test of paste, preview, accept, undo; desktop and phone screenshots | M |
| 2. Plan and command | Morning plan, Ctrl+K command bar, bucket UI | `CommandBar.tsx`, `server/ai/planDay.ts`, `server/ai/command.ts` | Tests that commands can't reach another user's tasks or run anything off the operation list; budget tests | L |
| 3. Keep it small | Rot check, weekly review, monthly report made read-only | `Triage.tsx`, `WeeklyReview.tsx`, `server/ai/triage.ts`, `review.ts` | JSON schema tests; old reports still render; review runs in your time zone | M |
| 4. Open it up | MCP server, tokens page in the drawer, landing page and README rewritten around the new idea | `server/mcp.ts`, token table, `LandingPage.tsx`, README.md | Token auth and scoping tests; a live test from Claude | M |

Each phase ships as draft PRs that pass CI and a fresh-context review, and PROGRESS.md gets rewritten at the end of each.

To control AI cost, small actions (brain dump, next step, triage) use Haiku 5.5 and planning and reviews use Sonnet 5.5, all under one daily budget per user.
