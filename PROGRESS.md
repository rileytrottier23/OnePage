# Progress log

Newest first. Each Claude session that changes something adds one entry here; keep the newest 10. See `CLAUDE.md` § Session handover.

## 2026-12-13 (CSP script-src)
- Changed: production now sends a Content Security Policy with `script-src`, `frame-src` and `worker-src` (PR #58, `server/index.ts`). Scripts may load only from this site, the Clerk instance's Frontend API host (`distinct-mink-4573.clerk.accounts.dev`) and Clerk's bot-check hosts.
- Checked: production build run locally against the same Clerk instance. Sign-up, sign-in, sign-out, adding a task and the AI Insights page all worked with no CSP errors in the console.
- Next: production uses a Clerk development instance (usage limits, no proxy). If it moves to a production instance or the `/api/__clerk` proxy, update the Frontend API host in the CSP.
- Open: generating an AI Insights report wasn't tested (no Anthropic key locally); the page and its data loaded.

## 2026-12-03 (Security scan fixes)
- Changed: editing a task, adding a subtask and editing a repeating task now use the same 1,000-character limit as creating a task (tests in `server/routes.textLength.test.ts`). Dependabot waits 7 days after a release before opening version-update PRs (security updates not delayed).
- Next: add a script-src rule to the Content Security Policy once Clerk's script hosts are confirmed with a sign-in test.
- Open: none.

## 2026-11-30 (Tailwind 4)
- Changed: moved to Tailwind CSS 4 (replaces Dependabot #51). Theme tokens now live in the `@theme` block of `client/src/index.css` (no `tailwind.config.ts` or `postcss.config.js`); the Vite plugin builds the CSS. Two spacing fixes keep pages matching v3: `.tasks-container` sibling spacing, and `mt-2` on the AI Insights month/year selects. Dependabot now groups major bumps into one PR.
- Checked: before/after screenshots of 9 pages at desktop and mobile width, identical apart from test timestamps.
- Open: menus, dialogs, toasts and the sign-in widget (Clerk) weren't screenshot-tested in their real state; glance at them after the deploy.

## 2026-11-25
- Changed: added this log and the Session handover rule in `CLAUDE.md`.
- Next: nothing queued.
- Open: none.
