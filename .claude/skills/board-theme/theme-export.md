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

- On a kit branch, add what is missing to `./theme` / `./theme/testing`
  ([authoring](../../../docs/board-theme-authoring.md) → "What you may import from kit").
- Do not finish or release the branch yet.

## B. Rehearse against the unreleased kit

- `pnpm josh theme:new <name> --kit <the A branch, packed>`.
- Move into the add-on the code, the tests, the def (intro, letter), the aliases and the sound.
- Check, all against that packed kit:
  - the add-on builds, and its tests and `boundary_suite` pass;
  - `board:replay` matches kit's golden `tools/board/golden/<name>.jsonl.gz`, with the parameters
    in `tools/board/board-golden.ts`;
  - each alias selects the theme;
  - `pnpm josh run:board:build` bundles it;
  - its sound matches the built-in's.
- Anything missing → add it to A and run B again.

## C. Release kit

- Finish A, merge it, `pnpm josh release`.

## D. Publish the add-on (the user)

- Create the GitHub repository, then the first publish by hand, `pnpm josh sync` for `publish.yml`,
  the Trusted Publisher, and `pnpm josh release` within 2 days:
  [authoring](../../../docs/board-theme-authoring.md) → "Publish to npm".

## E. Remove the built-in from kit

- Remove: its names and aliases, its defs row, its registry entry, its sound palette, its goldens
  (`<name>.jsonl.gz`, its `smooth-*.json` rows, its row in the sound score golden), its demo footer
  key, fixtures that borrow its data, and its mentions in docs, skills, `cspell.config.yaml` and
  `.env.example`.
- The add-on's kit peer range starts at the release from C.
- Then `pnpm josh gate`.
