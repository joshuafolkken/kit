# Add-on session pitfalls

Read when a step of [the add-on session](theme-export-addon.md) fails; the kit session's:
[pitfalls](theme-export-pitfalls.md); `theme:launch` and an older repository:
[upkeep pitfalls](theme-export-addon-pitfalls-upkeep.md). Each entry: symptom → cause → fix, and the
step that now prevents it. A new failure → add an entry here and fix that step in the same work.

## Add-on session

- The package is named `josh-theme-<name>` and has no lint setup → `theme:new` emits the unscoped
  name → set `@joshuafolkken/josh-theme-<name>`; `pnpm josh init`. Prevented by: step 1
  (`theme:new --scope`, `josh start`).
- `git add` / `git commit` and direct edits refused; a producer worktree cannot start → after
  `josh init`, `.claude/settings.json` denies them and the PreToolUse hook refuses edits; the fresh
  repository has no commit → make the first commit outside the session. Prevented by: step 1
  (`josh start` commits).
- Only built-in agent types listed; the session substituted `general-purpose` reading producer.md →
  kit's agents come from the `kit@kit` plugin, loaded only at session start, and `josh init` wrote
  it mid-session → restart the session; `/agents` lists `kit:producer`. Do not run `/plugin
  marketplace …` / `/plugin install` (the global `kit` marketplace entry pointing at another
  add-on's `node_modules` was a red herring). Prevented by: steps 1–2 (`josh init` runs in the
  setup line, before the session opens).
- Replies come in English → no CLAUDE.md there yet → start every prompt with `Reply to me in
  Japanese. Code, commands and identifiers stay as they are.` Prevented by: every prompt.
- `pnpm install`, `git checkout -b` refused although the prompt's second line declared no-filing →
  the hook did not accept the declaration after the English first line (cause not investigated);
  sent as a message of its own it is accepted → send 「このセッションは起票せずに」 alone before
  each prompt. Prevented by: step 2.
- A producer's install refused: "Grant missing: the person's own prompt before this producer's
  dispatch has no 「起票せずに」 and no 「このセッションは起票せずに」 declaration is recorded" → a
  restart (to load kit's agents) or resume ends the declaration, and the pasted prompt lacked
  「起票せずに」 → send 「このセッションは起票せずに」 alone after every restart or resume; every
  prompt ends with a 「起票せずに」 line. Prevented by: steps 2–3, prompts 2–3.
- Stopped on "Grant missing", the user sent 「このセッションは起票せずに」 alone, then a prompt; two
  producers ran and stopping one was refused without the user's order → the session resumes its
  pending step on the declaration alone, so the prompt dispatched a second → send only the
  declaration when the session waits for it; two running → let the first finish. Prevented by:
  step 2.3.
- The session does not know the earlier prompts → a restarted session starts empty → every prompt
  is self-contained (goal, state, paths, steps). Prevented by: prompt 2.
- A producer's work is gone → it stopped without a `WIP checkpoint:` and its worktree was removed →
  checkpoint after each step. Prevented by: prompt 2.
- A producer cannot switch the kit devDependency between packs: "Matched rule: `install`, a
  dependency change. A producer installs its worktree's locked dependencies with `pnpm install
  --frozen-lockfile` as the whole command…", then `ERR_PNPM_OUTDATED_LOCKFILE … (lockfile:
  file:./.kit/kit-<name>-export.tgz, manifest: file:./.kit/kit-<name>-remove.tgz)` → by design
  `scripts/hooks/implementation-authority.ts` lets a producer run only that install and refuses a
  local or tgz spec → after the export-pack checks pass and are committed, the user swaps once by
  hand on `wip/<name>` with the line the kit session fills in; a fresh `kit:producer` runs the
  remove-pack checks. Export pack first, then one swap, no swap back: kit's release (C) is the
  export branch, which the peer minimum targets, and the remove pack has the same `./theme`
  exports. Prevented by: no swap: the add-on stays on the export pack and kit checks it on the
  remove branch (add-on session, 3).
- `pnpm install --frozen-lockfile` fails in a producer's new worktree → `.kit/` is gitignored, so
  the worktree has no packs → each producer first copies the add-on repository's `.kit/` into its
  worktree's `.kit/`, then installs. Prevented by: prompt 2.
- After the swap the committed lockfile named `file:.kit/kit-<name>-remove.tgz`, but the repo root's
  `.kit/` held only the export pack; the file sat in an old producer worktree's `.kit/` (sha512
  matched) → the swap copied the pack into a worktree's `.kit/` → the swap line copies it into the
  root's `.kit/` and runs at the root; producers copy from the root `.kit/` only and stop on a pack
  the lockfile names but it lacks. Prevented by: no swap (add-on session, 3), prompt 2.
- No producer can move `wip/<name>` after the swap → the swap line left it checked out in that
  worktree → the line ended with `git switch --detach`. Prevented by: no swap (add-on session, 3).
- A producer reported "Unknown command: git:checkpoint" / "… tree:status" (named by the hook text)
  and asked the user to move branches by hand → the add-on's script `"josh": "josh"` resolves
  `node_modules/.bin/josh`; a fresh `.claude/worktrees/<id>` has no node_modules, so it falls
  through to the global `josh` on PATH, an older kit (1.883.0) without `git:checkpoint`,
  `tree:status` or `worktree:seed` → install first: copy `.kit/`, frozen install,
  `git:checkpoint <name> "start"`, install again if the lockfile changed; never `git checkout` /
  `git switch` (a refused git write). `pnpm josh version` shows which kit ran. Prevented by:
  prompt 2.
- Kit's `run:board` warns "skipped theme add-on @joshuafolkken/josh-theme-<name>: it cannot be
  loaded (Cannot find module …/dist/index.js)" → the add-on has no build yet → expected until it is
  built. Prevented by: add-on session, "While it runs".
- No `board:compare` in the add-on → it is kit-only → the add-on compared `board:replay` output
  with the gunzipped golden by `cmp` (next entry). Prevented by: add-on session, 3.1.
- The add-on's `board:replay` differs from the golden at line 1 (a 59-column offset) → the golden
  is recorded on kit's fixed harness (`tools/board/board-golden.test.ts`: `harness(LOCAL_THROUGHPUT,
  [plan_titled('a')])` + `paneled`), while the CLI reads the live repository; `harness` /
  `paneled` are not exported from `/theme/testing` → the kit session runs the golden parity check
  (byte-identical for isac and magi). Prevented by: add-on session, 3.1.
- Alias replays differ after line 31 / 51 → `board:replay` without `--at` reads the real clock, so
  two runs differ → pass `--at 1700000000000` to every replay compared; with it `isac` twice,
  `division` and `shd` were byte-identical. Prevented by: add-on session, 3.2; theme export B,
  "Replay hash".
- magi's alias replays, and two magi replays, differed with `--at` set → the CLI reads the live
  run, and magi's later beats show the processes panel (`APPS`, `NODE` and their live figures) →
  the alias check replays on the parity harness, byte-identical for every alias. Prevented by:
  add-on session, 3.2.
- No tool compares sound values → a scratch script deep-equals kit's def row and palette with the
  add-on's, ignoring only the palette-name rewrite. Prevented by: add-on session, 3.3.
- `role_style` returns stale colours → it caches on the identity of `colors` → pass an immutable
  value. Prevented by: prompt 2.

## D: first publish

- `pnpm login` ends in `ERR_PNPM_WEBAUTH_TIMEOUT` after the browser's "Authentication Successful",
  inside `theme:launch` too (2026-12-16) → `pnpm josh theme:launch` runs under safe-chain, whose
  registry proxy env every child inherits → `command pnpm login`. Prevented by: `theme:launch`
  (`theme-launch-steps.ts` → `without_safe_chain_proxy`).
- `pnpm publish`'s browser 2FA does not go on after the approval → the same proxy env. Prevented by:
  `theme:launch` (`theme-launch-steps.ts` → `without_safe_chain_proxy`).
- `npm whoami` answers E401 with pnpm logged in → npm keeps its own login. Prevented by:
  `theme:launch` (its trust step logs npm in).
- The first `josh release` fails "Could not find the commit that last changed the version within the
  last 30 commits that touched package.json." → the version came with the root commit, which has no
  parent to compare with → update kit; its release takes the root as the base when the log ends
  early. Prevented by: `scripts/release/release-plan.ts` → `find_version_base`. The fix ships in kit
  ≥ 1.4027.0; an add-on on an older kit bootstraps first (next entry).
- An add-on on an older kit cannot update itself: `josh adopt` stops at the registry migration
  ("Supply an exact target kit version"), or at the peer-floor or lockfile step with `exit timed
  out`, or with `aborted due to timeout` (a tarball check, before `scripts/lib/timeouts.ts` →
  `DOWNLOAD_TIMEOUT_MS`; fixed in kit ≥ 1.4046.0) → adopt runs from the installed kit: before 1.4030.0 it passes the tag
  `latest` to the migration and has no peer-floor raise; before the tsx fix its tsx steps spawn
  `node_modules/.bin/tsx`, which an add-on lacks (ENOENT) → from the add-on root, `pnpm add -D
  --config.@joshuafolkken:registry=https://registry.npmjs.org/ @joshuafolkken/kit@latest && git
  stash -u && pnpm josh adopt` (the new kit migrates at the exact version, installs, raises the peer
  floor, syncs, gates and opens the PR), then `pnpm josh followup "<title> #<N>"`, `git stash
  drop`, `pnpm josh release` ([`josh adopt`](../../../docs/josh-commands.md#josh-adopt)).
  `pnpm josh version --upgrade` fails there at the same tsx step and upgrades the global kit too.
  Prevented by: `scripts/version/upgrade-shell-command.ts` → the steps after the install run as
  `pnpm josh version:peer-floor <package>` / `pnpm josh version:gh-packages`, resolved in the tree the install
  left, `scripts/version/peer-floor-raise.ts`.
- After a CI-only merge, the first `josh release` planned 0.2.0 and went through → `pending` counts
  every merge since the version base, `ignore-for-release` included (the label only keeps a PR out
  of the notes) → intended: on a fresh add-on repository the first release plans the next minor;
  "Nothing to release" only when no merge follows the base.
- No tag, `production` branch or GitHub release after the manual first publish → `josh release`
  only opens and merges the version-bump PR; the workflows do the rest: main's CI dispatches
  `auto-tag.yml`, which pushes `v<version>`, starts `publish.yml` on it (npm via OIDC) and
  dispatches `production.yml` (merges the tag into `production`, creating it the first time) and
  `github-release.yml` (the release notes, once Publish succeeded) → expected until the first
  `josh release`. Prevented by: `docs/board-theme-authoring.md` → "Publish to npm".
- The add-on's PR #1 failed the Release classification check → it was opened with `gh pr create`,
  which adds no release label → open add-on PRs with `pnpm josh pr`; already open → `gh pr edit
  <n> --add-label ignore-for-release` and rerun the check.
- `npm trust github <pkg> --repo … --file publish.yml --allow-publish -y` failed EBADDEVENGINES →
  npm refuses to run inside a project whose `devEngines` names pnpm → run it from an empty temp
  directory; npm here (and its login) is the pnpm-only exception, pnpm having no `npm trust`
  (`operating-rules.md` → "pnpm-only"). Prevented by: `theme:launch` (its trust step runs npm from a
  temp directory).
- Authoring said "`pnpm josh release` within 2 days" or the Trusted Publisher expires → wrong: no
  release keeps it; the package exists from the manual first publish, and the next release of a
  merge that changes the package publishes through OIDC. Prevented by: `docs/board-theme-authoring.md`
  → "Publish to npm".

## Finish

- `document-byte-budget` refused a raised ceiling → the file shrank below it → lower it to the next
  block (`residency.md` → "at-ceiling").
- `issue-citation-budget` counted a placeholder like `#<digits>` as an Issue citation → record the
  count, or drop the `#` (`scripts/document/issue-citation-budget.ts`).
