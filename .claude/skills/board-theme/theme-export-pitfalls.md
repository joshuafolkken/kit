# Theme export pitfalls

Read when a step of [theme export](theme-export.md) or [the add-on session](theme-export-addon.md)
fails. Each entry: symptom → cause → fix, and the step that now prevents it. A new failure → add an
entry here and fix that step in the same work.

## Kit session

- A kit producer cannot write `~/Development/josh-theme-<name>` → it edits only inside
  `.claude/worktrees/` (`scripts/hooks/implementation-authority.ts`), and `theme:new` writes beside
  the main checkout → a separate session builds the add-on. Prevented by: B, add-on session.
- The add-on is skipped ("… is kit's own" / "… is kit's alias for …") → kit's names and aliases win
  over an add-on's (`run-board-theme-addon-find.ts` → `kept_of`) → build the remove branch early and
  pack it. Prevented by: B.
- `pnpm pack` prints "failed to write to stdout: Resource temporarily unavailable (os error 35)" →
  a stdout write error after the tgz is written → check it with `tar -tzf`. Prevented by: B.
- The add-on's kit dependency vanishes → the tgz lived in a kit worktree that was cleaned → copy the
  packs into the add-on's `.kit/` (gitignored). Prevented by: add-on session, prompt 1.
- The kit session sent the user `/plugin` commands → it read an agent list taken before the restart
  as one taken after → ask whether a relayed result came from a fresh session. Prevented by:
  add-on session, "The kit session".
- E left hits behind: test fixtures borrowed the theme's sound palette (not only `letter_ms`),
  `scripts/josh/josh-commands-progress.ts` usage text, generated usage blocks in docs,
  `THEME_ORDER` in `run-board-theme-names.ts` → the Issue's inventory was hand-made → grep the
  whole repository for the value and every alias; move a fixture to another theme's palette; fix a
  usage block at its source and run `pnpm josh command:derive`. Prevented by: 0, E.
- The add-on's tests need a fixture from another theme (`panel_text`) → kit did not export it →
  move it to `/theme/testing`. Prevented by: A.

## Add-on session

- The package is named `josh-theme-<name>` and has no lint setup → `theme:new` emits the unscoped
  name → set `@joshuafolkken/josh-theme-<name>`; `pnpm josh init`. Prevented by: prompt 1.
- `git add` / `git commit` and direct edits refused; a producer worktree cannot start → after
  `josh init`, `.claude/settings.json` denies them and the PreToolUse hook refuses edits; the fresh
  repository has no commit → the user makes the first commit by hand. Prevented by: step 2.
- Only built-in agent types listed; the session substituted `general-purpose` reading producer.md →
  kit's agents come from the `kit@kit` plugin, loaded only at session start, and `josh init` wrote
  it mid-session → restart the session; `/agents` lists `kit:producer`. Do not run `/plugin
  marketplace …` / `/plugin install` (the global `kit` marketplace entry pointing at another
  add-on's `node_modules` was a red herring). Prevented by: step 2.
- Replies come in English → no CLAUDE.md there yet → start every prompt with `Reply to me in
  Japanese. Code, commands and identifiers stay as they are.` Prevented by: both prompts.
- `pnpm install`, `git checkout -b` refused although the prompt's second line declared no-filing →
  the hook did not accept the declaration after the English first line (cause not investigated);
  sent as a message of its own it is accepted → send 「このセッションは起票しない」 alone before
  each prompt. Prevented by: steps 1 and 2.
- The session does not know the earlier prompts → a restarted session starts empty → every prompt
  is self-contained (goal, state, paths, steps). Prevented by: prompt 2.
- A producer's work is gone → it stopped without a `WIP checkpoint:` and its worktree was removed →
  checkpoint after each step. Prevented by: prompt 2.
- Kit's `run:board` warns "skipped theme add-on @joshuafolkken/josh-theme-<name>: it cannot be
  loaded (Cannot find module …/dist/index.js)" → the add-on has no build yet → expected until it is
  built. Prevented by: add-on session, "While it runs".
- No `board:compare` in the add-on → it is kit-only → compare `board:replay` output with the
  gunzipped golden by `cmp`. A difference may come from kit renaming the palette to
  `<name>-<digest>`; do not loosen the check, report the first differing line (outcome pending).
  Prevented by: prompt 2.
- No tool compares sound values → a scratch script deep-equals kit's def row and palette with the
  add-on's, ignoring only the palette-name rewrite. Prevented by: prompt 2.
- `role_style` returns stale colours → it caches on the identity of `colors` → pass an immutable
  value. Prevented by: prompt 2.
