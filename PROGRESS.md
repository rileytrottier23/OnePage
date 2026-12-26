# Progress

Current state only. See `CLAUDE.md` § Session handover.

## Goal
Turn OnePage into "the task list that keeps itself small" (AI-first roadmap, Dec 16, 2026), while keeping the current app available to roll back to.

## Done
- Rollback point: branch `classic-v1` is main as of Dec 16, 2026, before the redesign.
- Phase 0 (`phase-0-foundations`, draft PR 63): saved reorder inside a section (`tasks.position`), daily AI budget (`ai_usage`, `server/aiBudget.ts`), no more sidebar polling.
- Phase 1 (`phase-1-ai`, draft PR on top of phase 0):
  - `server/aiAssist.ts`: brain dump and next step on Claude Haiku 5.5 with structured output; routes `POST /api/ai/brain-dump` and `POST /api/ai/next-step`, 1 budget unit each.
  - `client/src/components/AiTray.tsx` above Today; logic in `client/src/lib/aiTray.ts`. "Make it a next step" in each task's menu.
  - Classic view switch (localStorage `onepage-view`), default new view.

## Next
- Phase 2: morning plan and the Ctrl+K command bar (see `docs/ROADMAP.md`).

## Not done or untested
- Railway's pre-deploy step runs `npm run db:migrate`: adds `tasks.position` (nullable) and the `ai_usage` table, nothing dropped. Checked on a scratch copy of the old schema (twice in a row, matches `db:push`); not yet run on the live database.
- No live Claude call made: prompts, `effort: "low"` on Haiku 5.5 and the zod output format are tested with a mocked SDK only.
- Not tested in a browser: drag reorder, the AI tray, the view switch.
- Budget units are taken before the Claude call, so a failed call still uses one.
- Daily jobs still run on server time (UTC on Railway).
- The insights route still loads each task's category one at a time (N+1).

## Files that matter now
`shared/schema.ts`, `server/routes.ts`, `server/aiAssist.ts`, `server/aiBudget.ts`, `client/src/components/AiTray.tsx`, `client/src/lib/aiTray.ts`, `client/src/pages/Home.tsx`
