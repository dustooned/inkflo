# inkflo — repo notes for Claude Code

This repo holds the inkflo app (Vite + TypeScript, `src/`) and its design prototypes (`design/`).
Read this before writing code. Current state: **`docs/BUILD-STATUS.md`**.

## What is here

```
design/
  inkflo-app.html        the shell prototype: home, book, five desks, export modal
  panel-carving.html     the deep Layout prototype: cuts, swap, detach, resize, even
  desk-preview.html      the original five-desk visual study
  preview-*.png          rendered states, used as visual acceptance references
PLAN.md                  product plan: desks, carving model, publish kit, build order
src/                     the app (see docs/BUILD-STATUS.md for the module map)
docs/
  BUILD-STATUS.md        ← what is built, verified and missing. Read this first.
  BUILD-HANDOFF.md       ← the build spec. Read this second.
  BRUSH-AND-INK.md       brush engine + inking requirements (Procreate / CSP parity)
```

The prototypes are **reference implementations**: geometry, interaction and visual language are
decided there. Port the behaviour, not the file structure. They are single-file HTML with no
build step; the app will be a real project.

## Rules

1. **The page document is the truth.** Panels, gutters and the print sheet are *derived* from
   stored cuts. Never persist derived geometry.
2. **One undo stack per book**, commands not snapshots. Every mutation goes through it.
3. **No backend.** IndexedDB for the library, `.inkflo` zip for files, static hosting only.
4. **Clean-room.** No assets, fonts, brushes or code from Clip Studio, Procreate or Adobe.
   Behaviour may be studied; bytes may not be shipped.
5. **One renderer.** Screen, export, motion and thumbnails all come from the same render path.
6. **Don't add a framework** unless the spec says so. Canvas 2D + DOM, like 2Dope.

## Branches and agents

Keep it simple. Several agents have shared this folder before, and the result was hours of sorting.

1. **One task, one short branch** from `main` (`feat/…`, `fix/…`). Open a PR, merge it the same day,
   delete the branch. Don't reuse a branch for a second task.
2. **One agent per folder.** If two agents work at once, each uses its own `git worktree`.
3. **Check `git status` before starting.** If it shows work you didn't make, stop and ask.
4. **Nothing uncommitted at the end of a session.** Unfinished work goes on its own `wip/…` branch,
   pushed, with no PR until it's done.
5. **Stage by path** (`git add <files>`), never `git add -A`.
6. **CI decides on the full browser run.** Locally, run the tests for what you changed; the full
   `npm run e2e` is flaky on the main PC under load.
7. **`main` is always deployable.** Merging to `main` deploys inkflo.xyz.

## Stack

Vite · TypeScript (strict) · Canvas 2D for art · SVG for page geometry · IndexedDB (idb-keyval
or raw) · Vitest · Playwright. No React/Vue/Svelte. No CSS framework; design tokens in
`src/styles/tokens.css` mirroring the prototype palette.

## Start here

1. `docs/BUILD-HANDOFF.md` — milestones, data model, acceptance criteria.
2. `docs/BRUSH-AND-INK.md` — the brush/inking contract for the Draw desk.
3. `design/inkflo-app.html` — the shell to port.
4. `design/panel-carving.html` — the Layout behaviour to port.
