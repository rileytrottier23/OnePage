# CLAUDE.md — OnePage

Read `SPEC.md` first. It says what this app is, what must stay true, and what we're not building.

## How to work with Riley
- Plan before coding. For anything bigger than a small fix, write a short plan and wait for a yes.
- If a change isn't in `SPEC.md`, say so and ask whether to update the spec first.
- Push back. If an idea is weak, risky or out of scope, say why. Don't just agree.
- Explain changes in plain language. Riley is a PM, not a full-time engineer.
- Show a task list for multi-step work.

## Working habits
- **Docs vs code:** when a doc (this file, `SPEC.md`, README) and the code disagree, follow the code, and list every mismatch you found in your final reply so the doc can be fixed.
- **Prove it works:** run the checks before saying something works, and paste the output. At the end of a task, say what you didn't test.
- **Never weaken tests:** don't weaken or delete an existing assertion or test to make a change pass. Fix the code, or stop and ask.
- **Read, then edit:** run the tests once before changing anything, so you know what was already failing. Then list the files you need, read them in one pass, make all the edits, and run the checks again.
- **No stray files:** don't create new markdown files without asking. Each fact lives in one file; update that file instead of starting another.
- **Say your assumptions:** before coding, state what you are assuming. If the request could mean two things, name both and ask instead of picking one quietly.
- **Surgical changes:** touch only the lines the task needs. Don't reformat or refactor nearby code. Mention unrelated dead code instead of deleting it, but remove anything your own change left unused.
- **One task, one session:** start a fresh session for each new task, or when a session gets long and slow, working from `PROGRESS.md` instead of a long chat history.
- **Fresh-eyes review:** before calling a change done, have a reviewer with fresh context check it: a subagent or a new session (a different model is better) that gets only the diff and the goal, never this conversation.
- **Hard checks over rules:** anything that must never break (user scoping, the AI spend cap) needs an automated test or CI check that fails when it breaks, not just a line in this file. If you find such a rule with no test, say so.

## Session handover
- At the start of a session, read `PROGRESS.md` to see where things stand.
- When a task finishes, or before moving to a fresh session, rewrite `PROGRESS.md` as current state only, 30 lines max: goal, done (with PR links), next step, anything broken or untested, files that matter now. Rewrite it; never append. Git history keeps the past.
- Lasting decisions go one line each in `SPEC.md` ("X because Y"), so the next session doesn't undo them.
- This repo is public: no secrets, user data or personal details in `PROGRESS.md`.

## Commands
| Task | Command |
|---|---|
| Install | `npm install` |
| Dev server (port 5000) | `npm run dev` |
| Typecheck | `npm run check` |
| Tests | `npx vitest run` |
| Build | `npm run build` |
| Push DB schema | `npm run db:push` |
| Apply schema updates (Railway runs this before each deploy) | `npm run db:migrate` |

## Layout
- `client/` React app (Tailwind, shadcn/ui, dnd-kit, TanStack Query)
- `server/` Express API: `routes.ts`, `storage.ts` (all DB access), `ai.ts` (Claude reports); tests sit next to the code as `*.test.ts`
- `shared/` Drizzle schema and shared types

## Rules
- **Tests first:** write or update a test for every behaviour change. Done means `npm run check`, `npx vitest run` and `npm run build` all pass (the same steps CI runs).
- **User scoping:** every query filters by the signed-in user's ID. Never add one that doesn't.
- **AI spend:** keep the report cap in place; don't raise it without asking.
- **One screen:** don't add pages or modals for core task work without checking `SPEC.md`.
- **Secrets:** never commit `.env` or keys. This repo is public.
- **Schema changes:** say what `db:push` will change and ask before running it against a real database.

## Deploy
Railway deploys from `main` using `railway.json`. The service sleeps when idle, so the first request after a pause is slow; that's expected.
