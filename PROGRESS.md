# Progress log

Newest first. Each Claude session that changes something adds one entry here; keep the newest 10. See `CLAUDE.md` § Session handover.

## 2026-11-30 (Tailwind 4)
- Changed: moved to Tailwind CSS 4 (replaces Dependabot #51). Theme tokens now live in the `@theme` block of `client/src/index.css` (no `tailwind.config.ts` or `postcss.config.js`); the Vite plugin builds the CSS. Two spacing fixes keep pages matching v3: `.tasks-container` sibling spacing, and `mt-2` on the AI Insights month/year selects. Dependabot now groups major bumps into one PR.
- Checked: before/after screenshots of 9 pages at desktop and mobile width, identical apart from test timestamps.
- Open: menus, dialogs, toasts and the sign-in widget (Clerk) weren't screenshot-tested in their real state; glance at them after the deploy.

## 2026-11-25
- Changed: added this log and the Session handover rule in `CLAUDE.md`.
- Next: nothing queued.
- Open: none.
