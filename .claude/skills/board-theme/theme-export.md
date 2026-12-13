# Move a built-in theme out to an add-on

Read when a theme built into kit moves to its own add-on package (ghost first, then isac and the
rest of epic #9654). The steps run in this order; B runs before kit's release in C, because an
export found missing after the release costs another kit release.

## 0. Investigate

- List every import from the theme's files to a kit module outside its folder that
  `@joshuafolkken/kit/theme` and `/theme/testing` do not export, test fixtures borrowed from other
  themes included.
- List the theme's sound palette and its def row.

## A. Widen kit's entries

- On a kit branch `wip/<name>-export`, add what is missing to `./theme` / `./theme/testing`
  ([authoring](../../../docs/board-theme-authoring.md) → "What you may import from kit").
- Do not finish or release the branch yet.

## B. Rehearse against the unreleased kit

Kit's own theme names and aliases always win over an add-on's, so parity cannot be shown against a
kit that still has the built-in.

- Build E on its own kit branch `wip/<name>-remove`, based on the export branch; it stays unfinished
  until the add-on is published.
- Pack both branches (`pnpm pack`).
- A kit session edits only inside its worktree, and `theme:new` writes beside the main checkout: a
  separate Claude session, opened by the user in `~/Development/josh-theme-<name>`, builds the
  add-on. Hand it a prompt naming, in this order:
  - the packed tgz paths: copy them into the add-on repo (`.kit/`, listed in `.gitignore`), so
    cleaning a kit worktree keeps its dependency;
  - setup, then stop: `pnpm josh theme:new <name> --kit <export pack>`, the package name set to
    `@joshuafolkken/josh-theme-<name>` by hand (it emits `josh-theme-<name>`), the kit devDependency
    `file:./.kit/<pack>.tgz`, `git init`, `pnpm install`, `pnpm josh init`. After `init` kit's guard
    denies that session `git add` / `git commit` and direct edits, and a producer worktree needs a
    first commit;
  - the user's first commit there by hand:
    `git add -A && git commit -m "Initial commit from josh theme:new <name> and josh init"`,
    then a restart of that session: kit's agents (`kit:producer`) load only at session start;
  - the user declares no-filing in that session (「このセッションは起票しない」); its producers move
    in the kit files (the code, the tests, the def (intro, letter), the aliases and the sound) and
    run the checks on `wip/<name>` with `WIP checkpoint:` commits:
    - against the export pack: the add-on builds, and its tests and `boundary_suite` pass;
    - against the remove pack: `board:replay` matches the export branch's
      `tools/board/golden/<name>.jsonl.gz` (`tools/` is not shipped), with the parameters in
      `tools/board/board-golden.ts`; each alias selects the theme; `pnpm josh run:board:build`
      bundles it; its sound matches the built-in's.
- Anything missing → add it to A, repack, and rerun the checks.
- While the add-on folder exists and kit still has the built-in, kit's `run:board` warns "skipped
  theme add-on … is kit's own": expected until E lands.

## C. Release kit

- Finish the export branch, merge it, `pnpm josh release`.

## D. Publish the add-on (the user)

- Create the GitHub repository, then the first publish by hand, `pnpm josh sync` for `publish.yml`,
  the Trusted Publisher, and `pnpm josh release` within 2 days:
  [authoring](../../../docs/board-theme-authoring.md) → "Publish to npm".

## E. Remove the built-in from kit

- On `wip/<name>-remove` (built in B), remove: its names and aliases, its defs row, its registry entry, its sound palette, its goldens
  (`<name>.jsonl.gz`, its `smooth-*.json` rows, its row in the sound score golden), its demo footer
  key, fixtures that borrow its data, and its mentions in docs, skills, `cspell.config.yaml` and
  `.env.example`.
- The add-on's kit peer range starts at the release from C.
- Finish the branch after D: merge `main`, then `pnpm josh gate`.
