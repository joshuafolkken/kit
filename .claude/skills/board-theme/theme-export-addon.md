# The add-on session (theme export, step B)

Read when [theme export](theme-export.md) B hands the add-on to its own Claude session. A kit
session's producers edit only inside `.claude/worktrees/`, and `theme:new` writes beside kit's main
checkout, so the user runs the setup line and opens a separate session; the kit session fills in the
line and the prompts below and hands them over. A failure met here: [add-on
pitfalls](theme-export-addon-pitfalls.md). The parity checks are the kit session's (3). Publishing
is one command, at D.

## The kit session

- Fill every `<…>`: `<name>`, the absolute tgz path `<export pack>`, `<files>` (the theme's files,
  def row and sound palette, listed in 0, with their paths in the export branch).
- Hand each prompt whole: a session started after a restart remembers nothing earlier.
- A result relayed from the add-on session → ask whether it came from a session started after the
  last restart before acting on it.
- Never hand over `/plugin marketplace …` / `/plugin install …`: the restart loads kit's agents.

## 1. Setup (the user)

One terminal line (`theme:new` refuses a folder that exists). It writes the scoped package with the
export pack copied into its `.kit/`, and `josh start` runs `josh init`, makes the first commit and
creates the public GitHub repository:

```sh
cd ~/Development/kit && pnpm josh theme:new <name> --scope @joshuafolkken --kit <export pack> && cd ../josh-theme-<name> && pnpm install && pnpm josh start --yes --github --public --profile full
```

## 2. The session (the user)

1. Open a Claude session in `~/Development/josh-theme-<name>`; `/agents` lists `kit:producer`
   (missing → restart).
2. Send 「このセッションは起票せずに」 as a message of its own.
3. A restart or resume ends the no-filing declaration. The session stopped waiting only for it
   (e.g. "Grant missing") → send 「このセッションは起票せずに」 alone and nothing more: it resumes the
   pending step, and a prompt after it dispatches a second producer. No step pending after a restart
   or resume → send it alone, then the prompt. Otherwise paste the prompt alone: each ends with
   「起票せずに」. Two producers running → let the first finish (stopping one needs the user's order;
   a restart loses its progress). Then prompt 2:

```text
Reply to me in Japanese. Code, commands and identifiers stay as they are.

Goal: move kit's built-in theme <name> into this add-on (@joshuafolkken/josh-theme-<name>) and show
it matches the built-in. State: theme:new output, josh start (josh init, one commit, the GitHub
repository). In .kit/: <export pack file
name> (kit with the widened ./theme entries).
Build through kit:producer agents on branch wip/<name>; each step ends with a `WIP checkpoint:`
commit (a producer stopping without one leaves nothing). A producer starts on its own worktree
branch at main, without node_modules; `.kit/` is gitignored. Its order: copy
~/Development/josh-theme-<name>/.kit/ into its worktree's .kit/ →
`pnpm install --frozen-lockfile` → `pnpm josh git:checkpoint <name> "start"` (brings wip/<name>
in) → `pnpm install --frozen-lockfile` again if the lockfile changed. Never git checkout / switch.
Copy from that root .kit/ only; it must hold every pack the lockfile names (one missing → report
its name and stop).
1. Move in from kit: <files>. Import kit only through @joshuafolkken/kit/theme and /theme/testing.
   Pass role_style an immutable `colors` value (it caches on its identity).
2. Against the export pack: pnpm build, pnpm test (boundary_suite included) and
   pnpm josh run:board:build (it bundles the theme) pass.
3. Leave the kit devDependency as it is. Report each check with its output line and the absolute
   path of the worktree whose dist/index.js was built, and stop.

起票せずに
```

## 3. Kit-side checks (the kit session)

After prompt 2's checks pass and are committed. The add-on stays on the export pack, kit's release
(theme export C) its peer minimum targets: no pack swap, no third prompt. Kit's own names shadow an
add-on's, so the checks run in kit on `wip/<name>-remove`, each with, before anything loads:
`JOSH_BOARD_THEME_ROOT=<the worktree prompt 2 reported>` (its `dist/index.js` built), `FORCE_COLOR=3`,
`TZ=UTC`, and `JOSH_BOARD_THEME`, `JOSH_BOARD_ICONS`, `NO_COLOR` unset. Main's `TICKS[name]`,
`SEED` and `SIZE` (`tools/board/board-golden.ts`) give `<ticks>` and the arguments.

1. Golden parity — the golden is recorded on a fixed harness the add-on cannot reach. Scratch
   script `.josh/tmp/scratch/<name>-parity.ts`: import dynamically `run-board-theme-addon-load`
   (print `INSTALLED`: it lists the add-on's dist), `run-board-fixture`, `run-board-panel-fixture`,
   `run-board-replay`; replay as `replayed()` in `tools/board/board-golden.test.ts`; write
   `lines_of(beats)` and main's golden gunzipped (`git show main:tools/board/golden/<name>.jsonl.gz`:
   E deletes it from the branch). `pnpm josh scratch:run <script>`, then `cmp`; exit 0 = parity.
2. Aliases — for `<theme>` = `<name>`, each alias, `wopr` and an unknown name, after
   `set -o pipefail`, `pnpm josh board:replay --theme <theme> --seed 1 --ticks <ticks> --columns 200
   --rows 50 --at 1700000000000 --mute`, piped to `shasum -a 256` and to `wc -l`: `<name>` and every
   alias equal, `wopr` different, the unknown name refused (exit 2, no default). The CLI reads the
   live run, so a beat showing the processes panel moves the hash run to run (pitfalls); 1's script
   replaying `--theme <alias>` is byte-identical to its `<name>` replay.
3. Def row and sound — a scratch script reads kit's `row_of('<name>')` and the add-on's `def` from
   `ADDONS`, and main's sources (`git archive main package.json scripts`, extracted under
   `.josh/tmp/scratch/`): the aliases, the intro and the raw `def.sound.palette` deep-equal
   (`isDeepStrictEqual`; kit renames the palette with a digest), and `typing(<letter_ms>, <dir>)` /
   `typed_end(<dir>)` byte-equal with main's WAVs, written to a scratch directory.

A check that fails → theme export B, "Anything missing".

## While it runs

- Kit's `run:board` warns "skipped theme add-on @joshuafolkken/josh-theme-<name>: it cannot be
  loaded (Cannot find module …/dist/index.js)" until the add-on is built, and "… is kit's own"
  while kit has the built-in: both expected until E lands.
