# Move a built-in theme out to an add-on

Read when a theme built into kit moves to its own add-on package (ghost first, then isac and the
rest of epic #9654). The steps run in this order; B runs before kit's release in C, because an
export found missing after the release costs another kit release.

An export minimizes the user's operations: a step a command can do goes into one (`theme:new`,
`josh start`, `theme:launch`), and what is left for the user is batched into one command or line.

## 0. Investigate

- List every import from the theme's files to a kit module outside its folder that
  `@joshuafolkken/kit/theme` and `/theme/testing` do not export, test fixtures borrowed from other
  themes included.
- List the theme's sound palette and its def row.
- A demo theme (rows in the host snaps / `ALLOWANCES` / `LEVELS`) also carries its snaps and rows to
  the add-on, taken from kit `main` before E lands (E gives its demo key to another theme).

## A. Widen kit's entries

- On a kit branch `wip/<name>-export`, add what is missing to `./theme` / `./theme/testing`
  ([authoring](../../../docs/board-theme-authoring.md) → "What you may import from kit"); a demo
  theme's comparators are exported already (→ "Demo comparison").
- Do not finish or release the branch yet.
- Landing it → ask the user for 「仕上げ」 ([principles](../../../prompts/collaboration-workflow/principles.md) → 「仕上げの了承を求める行」),
  then, after the verdict record, for `fullrun new` (CLAUDE.md → "Explicit invocation required").

## B. Rehearse against the unreleased kit

Kit's own theme names and aliases always win over an add-on's, so parity cannot be shown against a
kit that still has the built-in.

- Build E on its own kit branch `wip/<name>-remove`, based on the export branch; it stays unfinished
  until the add-on is published.
- Pack the export branch (`pnpm pack`); check the tgz with `tar -tzf`.
- A separate Claude session, opened by the user, builds the add-on: run
  [the add-on session](theme-export-addon.md), its prompts filled in by the kit session.
- The kit session then runs the kit-side checks on `wip/<name>-remove` against the add-on's built
  checkout: golden parity, aliases, def row and sound ([the add-on session](theme-export-addon.md)
  → "3. Kit-side checks").
- Anything missing → add it to A, repack, and rerun the checks.

### Replay hash

The baseline is kit-side check 2's `<name>` hash and line count ([the add-on
session](theme-export-addon.md) → "3. Kit-side checks"; magi: `d22e42ab…`, 141 lines). Each
recheck (before C, before D) reruns that check, with main's arguments verbatim, against the add-on
checkout after `pnpm build` and `pnpm josh run:board:build` there, and records both.
Pitfalls: [kit session](theme-export-pitfalls.md).

## C. Release kit

- Finish the export branch, merge it, `pnpm josh release`.

## D. Publish the add-on (the user)

- At the add-on root, `pnpm josh theme:launch` (handed as one line: `principles.md` →
  "concise-reply"), and answer the browser approvals it opens. It
  resumes at the first step not done; its steps: [authoring](../../../docs/board-theme-authoring.md)
  → "Publish to npm"; a failure: [upkeep pitfalls](theme-export-addon-pitfalls-upkeep.md).

## E. Remove the built-in from kit

- On `wip/<name>-remove` (built in B), remove: its names and aliases, its defs row, its registry
  entry, its sound palette, its goldens (`<name>.jsonl.gz`, its `smooth-*.json` rows, its row in the
  sound score golden), its demo footer key, every hit listed in 0, and its mentions in docs, skills,
  `cspell.config.yaml` and `.env.example`. A fixture using its palette moves to another theme's.
- A generated usage block: fix its source, then `pnpm josh command:derive`.
- Finish the branch after D: merge `main`, then `pnpm josh gate`.
- The removal grows the metrics → before the gate, `pnpm josh metrics --accept --reason "<why>"`
  ([land a wip branch](../../../docs/how-to/land-a-wip-branch.md) → "Hand the branch to a run",
  step 2).
- The removal deletes tests (isac: 59) → the landing PR body needs a `## 消えたテストの処置` line
  per deleted test file and per renamed or removed title, or the `josh ship` preflight refuses it
  ([report format](../../../prompts/collaboration-workflow/report-format.md) → "PR 本文の消えたテストの処置").
- Landing it → 「仕上げ」, the verdict record, then the user's `fullrun #<child> --wip <name>-remove` —
  the theme's epic child, never `new`: a new landing Issue leaves the child open for a hand close.
- The removal PR's title or body tells users `<name>` now needs `pnpm add -D
  @joshuafolkken/josh-theme-<name>` and links [install](../../../docs/board-theme-install.md).
- After it merges → `pnpm josh release` in kit: C's release still has the built-in.
- Before handing an add-on (`josh-theme-*`) command → read its entry in
  [add-on pitfalls](theme-export-addon-pitfalls.md); the add-on's installed kit version must contain
  every fix that entry names, else it updates kit first.
- After that release → in the add-on, `pnpm josh main:sync` (adopt refuses a dirty tree, another
  branch or a behind `main`), `pnpm josh adopt`, `pnpm josh followup "<title> #<N>"` with the title
  it prints, then `pnpm josh release` ([`josh adopt`](../../../docs/josh-commands.md#josh-adopt)),
  never chained with `&&`: followup's "Human merge required" exits 0 → merge the PR on GitHub,
  re-run followup, then `release` ([upkeep pitfalls](theme-export-addon-pitfalls-upkeep.md));
  an add-on on an older kit bootstraps first ([upkeep pitfalls](theme-export-addon-pitfalls-upkeep.md)).
  Never `josh latest` + `josh release` by hand: that skips sync, gate, PR and merge, and `release`
  reads only `origin/<default>`. Every add-on at once: from kit, `pnpm josh propagate --dry-run`, then
  `pnpm josh propagate` (whether its targets include `josh-theme-*` is unverified).

## Known gaps

Each: gap → what a person does now → the idea that would close it.

- The add-on's first CI on `main` after the sync push is checked by no step → a person watches it →
  none tried yet.
- Setup is one pasted line → the user pastes it → `theme:new` gains a repeatable `--kit` and a
  `--start` that runs install and `josh start` (untried).
- npm shows a package's trusted publishers only past browser 2FA (`npm trust list` included, seen
  2026-12-16) → `theme:launch` reads no trust state: it runs the trust step until `publish.yml` has
  released, an E409 "already exists" counting as done → each pass before that release asks one
  browser approval.
- The add-on follow-up after E is run by no step → a person runs `adopt`, `followup`, `release` →
  `propagate` right after kit's release, or auto-ok pickup by the add-on's backlogrun (untried).
