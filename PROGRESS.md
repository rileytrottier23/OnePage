# Progress

Current state only. See `CLAUDE.md` § Session handover.

## Goal
Turn OnePage into "the task list that keeps itself small" (AI-first roadmap, Dec 16, 2026), while keeping the current app available to roll back to.

## Done
- Rollback point: branch `classic-v1` is main as of Dec 16, 2026, before the redesign.
- Phase 0 foundations (branch `phase-0-foundations`, draft PR):
  - Drag-to-reorder inside a section now saves (`tasks.position`; `server/routes.ts` reorder route, `client/src/lib/taskOrder.ts`). A task moved to another section or parent drops its saved position (`server/taskPosition.ts`).
  - Daily AI budget table and helper (`ai_usage`, `server/aiBudget.ts`), not yet used by a route.
  - Home no longer polls localStorage every 500 ms for the sidebar; Header fires a window event.

## Next
- Phase 1: brain dump and next-step AI (Claude Haiku 5.5, structured output, uses the budget), the AI tray above Today, and a classic view switch.

## Not done or untested
- Railway's pre-deploy step runs `npm run db:migrate`: adds `tasks.position` (nullable) and the `ai_usage` table, nothing dropped. Checked on a scratch copy of the old schema (twice in a row, matches `db:push`); not yet run on the live database.
- Drag-and-drop reordering wasn't tested in a browser.
- Daily jobs still run on server time (UTC on Railway).
- The insights route still loads each task's category one at a time (N+1); left alone to keep this change small.

## Files that matter now
`shared/schema.ts`, `server/routes.ts`, `server/storage.ts`, `server/aiBudget.ts`, `client/src/pages/Home.tsx`, `client/src/lib/taskOrder.ts`
