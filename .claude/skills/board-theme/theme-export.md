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
- Pack both branches (`pnpm pack`); check each tgz with `tar -tzf`.
- A separate Claude session, opened by the user, builds the add-on: run
  [the add-on session](theme-export-addon.md), its prompts filled in by the kit session.
- Anything missing → add it to A, repack, and rerun the checks.

## C. Release kit

- Finish the export branch, merge it, `pnpm josh release`.

## D. Publish the add-on (the user)

- Create the GitHub repository, then the first publish by hand, `pnpm josh sync` for `publish.yml`,
  the Trusted Publisher, and `pnpm josh release` within 2 days:
  [authoring](../../../docs/board-theme-authoring.md) → "Publish to npm".

## E. Remove the built-in from kit

- On `wip/<name>-remove` (built in B), remove: its names and aliases, its defs row, its registry
  entry, its sound palette, its goldens (`<name>.jsonl.gz`, its `smooth-*.json` rows, its row in the
  sound score golden), its demo footer key, every hit listed in 0, and its mentions in docs, skills,
  `cspell.config.yaml` and `.env.example`. A fixture using its palette moves to another theme's.
- A generated usage block: fix its source, then `pnpm josh command:derive`.
- The add-on's kit peer range starts at the release from C.
- Finish the branch after D: merge `main`, then `pnpm josh gate`.
