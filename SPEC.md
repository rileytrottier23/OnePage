# OnePage — Spec

> Living spec. Update it before changing what the app does. Items marked *(draft)* are Claude's best reading of the current app and need Riley's confirmation.

## What it is
A task manager where everything fits on one screen. Tasks are grouped by category, with a Today section, subtasks, recurring tasks and a monthly AI report on what you got done.

Hosted on Railway. Riley's first AI build.

## Who it's for
- Riley, for personal task tracking.
- Anyone who wants a fast, keyboard-friendly list without project-management overhead. Sign-ups are open.

## Core features (v1)
| Feature | Notes |
|---|---|
| One-screen layout | All categories and tasks visible at once |
| Today section | Quick access to what matters now |
| Categories | Custom, editable |
| Subtasks | Tab to indent, Shift+Tab to unindent |
| Multi-line paste | Paste several lines to create several tasks |
| Drag and drop | Move tasks between categories, and reorder inside a section (the order is saved) |
| Recurring tasks | Daily, weekly, monthly, quarterly |
| Archive | Completed tasks move to a reviewable archive |
| Monthly AI report | Claude summarizes what you finished; saved and regenerable |
| AI tray (new view) | Above Today. Brain dump: Ctrl+Enter turns free text into task cards. Next step: a task's menu asks Claude for a more concrete rewrite. Nothing is saved until a card is accepted (Enter adds, Esc skips, Ctrl+Z undoes). Each call costs 1 of the 25 daily AI units |
| Classic view | A switch (saved in the browser) that hides the AI tray and AI menu items, so the app works as before |
| Accounts | Clerk |

## Must stay true
- Everything stays on one screen. No extra pages for core task work.
- Every task and report is scoped to the signed-in user.
- AI report generation stays capped to control spend. The monthly report keeps its 10-a-day cap; the newer AI features share a daily budget of 25 units per user (`server/aiBudget.ts`).
- Fast: typing a task and pressing Enter should feel instant.
- Server errors may be sent to Sentry, but error reports never include task text, request bodies or user details (`server/sentry.ts`).

## Not building (v1) *(draft)*
- Teams, sharing or assigning tasks to others
- Due-date calendars or Gantt views
- Mobile apps (web only)
- Integrations with other task tools
- Paid plans

## Decisions
- Dec 16, 2026: OnePage becomes "the task list that keeps itself small" (roadmap: "OnePage roadmap: AI-first task manager").
- Dec 16, 2026: soft buckets (Today, This week, Someday) instead of due dates, because dates turn a short list into a calendar.
- Dec 16, 2026: AI budget is 25 actions a day per user, and a morning plan or weekly review counts as 3, because spend has to stay capped with open sign-ups.
- Dec 16, 2026: the weekly review will replace the monthly report, because a week is short enough to act on. Old reports stay readable.
- Dec 16, 2026: MCP server comes in phase 4, with list, add and complete only, because write access from other tools should start small.
- Dec 16, 2026: the current app stays available (branch `classic-v1`, plus a classic view in the app), and schema changes stay additive, so the redesign can be rolled back.
- Dec 17, 2026: live schema changes ship as idempotent statements in `server/schemaUpdates.ts`, run by Railway's pre-deploy step, because a failed update then stops the deploy and the old version stays up.

## Open questions
- Should OnePage move from Clerk to Better Auth to match ReflectAI?
