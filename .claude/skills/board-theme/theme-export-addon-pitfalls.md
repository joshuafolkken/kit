# Add-on session pitfalls

Read when a step of [the add-on session](theme-export-addon.md) fails; the kit session's:
[pitfalls](theme-export-pitfalls.md). Each entry: symptom → cause → fix, and the step that now
prevents it. A new failure → add an entry here and fix that step in the same work.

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
  Japanese. Code, commands and identifiers stay as they are.` Prevented by: every prompt.
- `pnpm install`, `git checkout -b` refused although the prompt's second line declared no-filing →
  the hook did not accept the declaration after the English first line (cause not investigated);
  sent as a message of its own it is accepted → send 「このセッションは起票しない」 alone before
  each prompt. Prevented by: steps 1 and 2.
- A producer's install refused: "Grant missing: the person's own prompt before this producer's
  dispatch has no 「起票せずに」 and no 「このセッションは起票せずに」 declaration is recorded" → a
  restart (to load kit's agents) or resume ends the declaration, and the pasted prompt lacked
  「起票せずに」 → send 「このセッションは起票せずに」 alone after every restart or resume; every
  prompt ends with a 「起票せずに」 line. Prevented by: steps 1–3, prompts 1–3.
- Stopped on "Grant missing", the user sent 「このセッションは起票せずに」 alone, then a prompt; two
  producers ran and stopping one was refused without the user's order → the session resumes its
  pending step on the declaration alone, so the prompt dispatched a second → send only the
  declaration when the session waits for it; two running → let the first finish. Prevented by:
  step 2.3.
- The session does not know the earlier prompts → a restarted session starts empty → every prompt
  is self-contained (goal, state, paths, steps). Prevented by: prompts 2 and 3.
- A producer's work is gone → it stopped without a `WIP checkpoint:` and its worktree was removed →
  checkpoint after each step. Prevented by: prompts 2 and 3.
- A producer cannot switch the kit devDependency between packs: "Matched rule: `install`, a
  dependency change. A producer installs its worktree's locked dependencies with `pnpm install
  --frozen-lockfile` as the whole command…", then `ERR_PNPM_OUTDATED_LOCKFILE … (lockfile:
  file:./.kit/kit-<name>-export.tgz, manifest: file:./.kit/kit-<name>-remove.tgz)` → by design
  `scripts/hooks/implementation-authority.ts` lets a producer run only that install and refuses a
  local or tgz spec → after the export-pack checks pass and are committed, the user swaps once by
  hand on `wip/<name>` with the line the kit session fills in; a fresh `kit:producer` runs the
  remove-pack checks. Export pack first, then one swap, no swap back: kit's release (C) is the
  export branch, which the peer minimum targets, and the remove pack has the same `./theme`
  exports. Prevented by: step 3 between prompts 2 and 3.
- `pnpm install --frozen-lockfile` fails in a producer's new worktree → `.kit/` is gitignored, so
  the worktree has no packs → each producer first copies the add-on repository's `.kit/` into its
  worktree's `.kit/`, then installs. Prevented by: prompts 2 and 3.
- After the swap the committed lockfile named `file:.kit/kit-<name>-remove.tgz`, but the repo root's
  `.kit/` held only the export pack; the file sat in an old producer worktree's `.kit/` (sha512
  matched) → the swap copied the pack into a worktree's `.kit/` → the swap line copies it into the
  root's `.kit/` and runs at the root; producers copy from the root `.kit/` only and stop on a pack
  the lockfile names but it lacks. Prevented by: step 3, prompts 2 and 3.
- No producer can move `wip/<name>` after the swap → the swap line left it checked out in that
  worktree → the line ends with `git switch --detach`. Prevented by: step 3.
- A producer reported "Unknown command: git:checkpoint" / "… tree:status" (named by the hook text)
  and asked the user to move branches by hand → the add-on's script `"josh": "josh"` resolves
  `node_modules/.bin/josh`; a fresh `.claude/worktrees/<id>` has no node_modules, so it falls
  through to the global `josh` on PATH, an older kit (1.883.0) without `git:checkpoint`,
  `tree:status` or `worktree:seed` → install first: copy `.kit/`, frozen install,
  `git:checkpoint <name> "start"`, install again if the lockfile changed; never `git checkout` /
  `git switch` (a refused git write). `pnpm josh version` shows which kit ran. Prevented by:
  prompts 2 and 3.
- Kit's `run:board` warns "skipped theme add-on @joshuafolkken/josh-theme-<name>: it cannot be
  loaded (Cannot find module …/dist/index.js)" → the add-on has no build yet → expected until it is
  built. Prevented by: add-on session, "While it runs".
- No `board:compare` in the add-on → it is kit-only → the add-on compared `board:replay` output
  with the gunzipped golden by `cmp` (next entry). Prevented by: theme export B, golden parity.
- The add-on's `board:replay` differs from the golden at line 1 (a 59-column offset) → the golden
  is recorded on kit's fixed harness (`tools/board/board-golden.test.ts`: `harness(LOCAL_THROUGHPUT,
  [plan_titled('a')])` + `paneled`), while the CLI reads the live repository; `harness` /
  `paneled` are not exported from `/theme/testing` → the kit session runs the golden parity check
  (byte-identical for isac). Prevented by: theme export B, golden parity; prompt 3 has no golden
  step.
- Alias replays differ after line 31 / 51 → `board:replay` without `--at` reads the real clock, so
  two runs differ → pass `--at 1700000000000` to every replay compared; with it `isac` twice,
  `division` and `shd` were byte-identical. Prevented by: prompt 3 (alias check), theme export B,
  "Replay hash".
- No tool compares sound values → a scratch script deep-equals kit's def row and palette with the
  add-on's, ignoring only the palette-name rewrite. Prevented by: prompt 3.
- `role_style` returns stale colours → it caches on the identity of `colors` → pass an immutable
  value. Prevented by: prompt 2.
- When D came, the add-on still had the kit devDependency `file:./.kit/kit-isac-export.tgz` and the
  peer `>=1.4010.0` → no step switched them to C's release → one line sets both to
  `>=1.<C minor>.0`. Prevented by: step 4, theme export D.
- C's kit release could not be installed for 3 days → the theme template's `pnpm-workspace.yaml`
  lacked the kit `minimumReleaseAgeExclude` entry → `theme:new` writes it; an older repository adds
  it by hand. Prevented by: `templates/theme/pnpm-workspace.yaml.template`, step 4.
- With that entry added by hand, step 4's `pnpm add` still failed: ERR_PNPM_NO_MATCHING_VERSION
  ("latest release … is 1.3954.0"), "Safe-chain: Some package versions were suppressed … minimum
  package age" → safe-chain reads `.aikido`, which listed only `vite` → add the kit line to
  `.aikido` too (`josh init` / `josh sync` mirror it). Prevented by: step 4.
