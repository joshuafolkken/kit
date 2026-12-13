# The add-on session (theme export, steps B and D)

Read when [theme export](theme-export.md) B hands the add-on to its own Claude session, and at D
for step 4. A kit
session's producers edit only inside `.claude/worktrees/`, and `theme:new` writes beside kit's main
checkout, so the user opens a separate session; the kit session fills in the prompts below and hands
them over. A failure met here: [add-on pitfalls](theme-export-addon-pitfalls.md). Golden parity is
the kit session's: [theme export](theme-export.md) → "Golden parity".

## The kit session

- Fill every `<…>`: `<name>`, `<aliases>`, the absolute tgz paths `<export pack>` / `<remove pack>`,
  `<ticks>` (main's `tools/board/board-golden.ts` → `TICKS[name]`), `<files>` and `<sound>` (the
  theme's files, def row and sound palette, listed in 0, with their paths in the export branch),
  `<minor>` (the minor of C's kit release, step 4).
- Hand each prompt whole: a session started after a restart remembers nothing earlier.
- A result relayed from the add-on session → ask whether it came from a session started after the
  last restart before acting on it.
- Never hand over `/plugin marketplace …` / `/plugin install …`: the restart loads kit's agents.

## 1. Setup (the user)

1. Open a Claude session in `~/Development` (`theme:new` refuses a folder that exists).
2. Send 「このセッションは起票せずに」 as a message of its own, then prompt 1:

```text
Reply to me in Japanese. Code, commands and identifiers stay as they are.

Set up the theme add-on repository ~/Development/josh-theme-<name>, then stop. Move no theme code.
1. cd ~/Development/kit && pnpm josh theme:new <name> --kit <export pack>
2. Create ~/Development/josh-theme-<name>/.kit/ (theme:new ignores it; an older repo adds `.kit/`
   to .gitignore) and copy into it: <export pack>, <remove pack>. Check each tgz with `tar -tzf`.
3. package.json: name `@joshuafolkken/josh-theme-<name>`; the kit devDependency
   `file:./.kit/<export pack file name>`.
4. In ~/Development/josh-theme-<name>: git init, pnpm install, pnpm josh init, pnpm josh sync
   (kit's .github/ and .gitignore: theme-export-addon-pitfalls-upkeep.md).
5. Commit nothing. Report `git status --short` and stop.

起票せずに
```

## 2. First commit and restart (the user)

After `josh init` kit's guard denies that session `git add` / `git commit`, and a producer worktree
needs a first commit.

1. In `~/Development/josh-theme-<name>`:
   `git add -A && git commit -m "Initial commit from josh theme:new <name> and josh init"`.
2. Quit the session; open a new one in `~/Development/josh-theme-<name>`; `/agents` lists
   `kit:producer` (missing → restart again).
3. A restart or resume ends the no-filing declaration. The session stopped waiting only for it
   (e.g. "Grant missing") → send 「このセッションは起票せずに」 alone and nothing more: it resumes the
   pending step, and a prompt after it dispatches a second producer. No step pending after a restart
   or resume → send it alone, then the prompt. Otherwise paste the prompt alone: each ends with
   「起票せずに」. Two producers running → let the first finish (stopping one needs the user's order;
   a restart loses its progress). Then prompt 2:

```text
Reply to me in Japanese. Code, commands and identifiers stay as they are.

Goal: move kit's built-in theme <name> into this add-on (@joshuafolkken/josh-theme-<name>) and show
it matches the built-in. State: theme:new output, josh init, one commit. In .kit/: <export pack file
name> (kit with the widened ./theme entries), <remove pack file name> (kit without the built-in).
Build through kit:producer agents on branch wip/<name>; each step ends with a `WIP checkpoint:`
commit (a producer stopping without one leaves nothing). A producer starts on its own worktree
branch at main, without node_modules; `.kit/` is gitignored. Its order: copy
~/Development/josh-theme-<name>/.kit/ (both packs) into its worktree's .kit/ →
`pnpm install --frozen-lockfile` → `pnpm josh git:checkpoint <name> "start"` (brings wip/<name>
in) → `pnpm install --frozen-lockfile` again if the lockfile changed. Never git checkout / switch.
Copy from that root .kit/ only; it must hold every pack the lockfile names (one missing → report
its name and stop).
1. Move in from kit: <files>. Import kit only through @joshuafolkken/kit/theme and /theme/testing.
   Pass role_style an immutable `colors` value (it caches on its identity).
2. Against the export pack: pnpm build and pnpm test (boundary_suite included) pass.
3. Leave the kit devDependency as it is. Report each check with its output line, and stop.

起票せずに
```

## 3. Swap to the remove pack (the user)

Once, by hand, after prompt 2's checks pass and their `WIP checkpoint:` is committed; no swap back. The export pack is
kit's release (theme export C), which the add-on's peer minimum targets, so the build and tests must
pass on it; the remove pack has the same `./theme` exports. A producer cannot swap: its only install
is `pnpm install --frozen-lockfile` (`scripts/hooks/implementation-authority.ts`). The kit session
fills in one line and hands it over. It runs at the add-on repo root and first copies the pack into
the root's `.kit/`, which producers copy from; never a worktree's `.kit/`:

```text
cd ~/Development/josh-theme-<name> && cp <remove pack> .kit/<remove pack file name> && git switch wip/<name> && pnpm add -D file:./.kit/<remove pack file name> && git commit -am "WIP checkpoint: point kit devDependency at <remove pack file name>" && git switch --detach
```

The trailing detach frees `wip/<name>`: a branch left checked out there cannot be moved by a producer.

Then prompt 3 (a restart or resume before it → 2.3 first):

```text
Reply to me in Japanese. Code, commands and identifiers stay as they are.

Goal: show the add-on @joshuafolkken/josh-theme-<name> matches kit's former built-in theme <name>.
State: wip/<name> holds the moved theme, passing on the export pack; its last commit points the kit
devDependency at .kit/<remove pack file name> (kit without the built-in). The kit session checks
golden parity, not this one. Work through one kit:producer agent on wip/<name>, ending with a
`WIP checkpoint:` commit. It starts on its own worktree branch at main, without node_modules;
`.kit/` is gitignored. Its order: copy ~/Development/josh-theme-<name>/.kit/ into its worktree's
.kit/ → `pnpm install --frozen-lockfile` → `pnpm josh git:checkpoint <name> "start"` (brings
wip/<name> in) → `pnpm install --frozen-lockfile` again if the lockfile changed → pnpm build.
Copy from that root .kit/ only; it must hold every pack the lockfile names (one missing → report
its name and stop). Never git checkout / switch. Leave the kit devDependency as it is. Checks:
- pnpm josh run:board:build bundles the theme.
- Aliases: after it, for <theme> = <name>, each of <aliases>, wopr and an unknown name, run
  pnpm josh board:replay --theme <theme> --seed 1 --ticks <ticks> --columns 200 --rows 50 --at 1700000000000 --mute
  after set -o pipefail, piped to shasum -a 256 and to wc -l. Print both per <theme>: <name> and
  every alias are equal; wopr and the unknown name differ (no fallback to a default).
- A scratch script deep-equals the add-on's def row and sound palette with kit's <sound>,
  ignoring only the palette-name rewrite.
Report each check with its output line.

起票せずに
```

## 4. Point kit at the release (the user)

Once, by hand, after C's kit release is on the registry and before D: the published package then
carries no `file:./.kit/…`, and its peer minimum is the first kit with the widened `./theme`. The
kit session fills in one line and hands it over; it runs at the add-on repo root, as step 3:

```text
cd ~/Development/josh-theme-<name> && git switch wip/<name> && pnpm add -D --save-peer '@joshuafolkken/kit@>=1.<minor>.0' && pnpm build && pnpm test && git commit -am "WIP checkpoint: point kit at release 1.<minor>.0" && git switch --detach
```

`pnpm-workspace.yaml` lacks `'@joshuafolkken/kit'` under `minimumReleaseAgeExclude` (a repository
made before `theme:new` wrote it) → add it first, in this step, there and under
`safe-chain.npm.minimumPackageAgeExclusions` in `.aikido` (what `josh init` / `josh sync` mirror;
safe-chain reads only `.aikido`); the commit carries `.aikido` too. The release is younger than the
age window. Its test script lacks `--exclude '.claude/**'` (`templates/theme/package.json.template`)
→ first `pnpm pkg set scripts.test="vitest run --exclude '.josh/**' --exclude '.claude/**'"`; the
commit carries `package.json`. It lacks `.github/` or `.gitignore` lacks `.claude/worktrees/` (setup
step 4 ran no `pnpm josh sync`) → first `pnpm josh sync`, then `git add .gitignore .github`; the
commit carries both.

## While it runs

- Kit's `run:board` warns "skipped theme add-on @joshuafolkken/josh-theme-<name>: it cannot be
  loaded (Cannot find module …/dist/index.js)" until the add-on is built, and "… is kit's own"
  while kit has the built-in: both expected until E lands.
