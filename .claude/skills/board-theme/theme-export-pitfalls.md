# Theme export pitfalls

Read when a step of [theme export](theme-export.md) fails in the kit session; the add-on session's:
[add-on pitfalls](theme-export-addon-pitfalls.md). Each entry: symptom → cause → fix, and the step
that now prevents it. A new failure → add an entry here and fix that step in the same work.

## Kit session

- A kit producer cannot write `~/Development/josh-theme-<name>` → it edits only inside
  `.claude/worktrees/` (`scripts/hooks/implementation-authority.ts`), and `theme:new` writes beside
  the main checkout → a separate session builds the add-on. Prevented by: B, add-on session.
  Write access is not granted because:
  - hooks refuse it in 3 places;
  - granting it would delay isac;
  - the worktree isolation is lost.
- The add-on is skipped ("… is kit's own" / "… is kit's alias for …") → kit's names and aliases win
  over an add-on's (`run-board-theme-addon-find.ts` → `kept_of`) → build the remove branch early and
  pack it. Prevented by: B.
- `pnpm pack` prints "failed to write to stdout: Resource temporarily unavailable (os error 35)" →
  a stdout write error after the tgz is written → check it with `tar -tzf`. Prevented by: B.
- The add-on's kit dependency vanishes → the tgz lived in a kit worktree that was cleaned → copy the
  packs into the add-on's `.kit/` (gitignored). Prevented by: add-on session, step 1 (`theme:new
  --kit <tgz>` copies the pack there).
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
- The remove pack (`pnpm pack --out .kit/kit-<name>-remove.tgz`, 10 MB) sat untracked in kit, and
  a checkpoint would commit it → kit did not ignore `.kit/` → kit's `.kit/.gitignore` ignores it
  (not the root `.gitignore`, which every consumer receives). Prevented by: `.kit/.gitignore`.
- A recheck's replay sha256 differs from the baseline → the recheck ran `--ticks 40` without
  `--columns` / `--rows` → B, "Replay hash", verbatim. Prevented by: B.
- `board:replay` in a fresh add-on worktree exits 2 with no output (an empty input's sha256) → no
  `dist/index.js` before `pnpm build` → B, "Replay hash". Prevented by: B.
- `--finish-quote does not carry the user's own call for the finish` → the user's words were not
  「仕上げ」 → ask for 「仕上げ」. Prevented by: A.
