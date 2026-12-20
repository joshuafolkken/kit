# Writing a run:board theme

For anyone writing a `run:board` theme outside kit, third parties included. Installing and using one: [board-theme-install.md](./board-theme-install.md).

## Start from the template

`pnpm josh theme:new <name>`, run in a project that uses kit, writes `josh-theme-<name>` beside the project's main checkout: the package below, a theme that draws its name on the level line, both tests and a `README.md`. `--scope <@scope>` names the package `@scope/josh-theme-<name>`. `--kit <spec>` installs kit from a local tarball (copied into the repository's gitignored `.kit/`) or directory instead of the registry. Then, the line `theme:new` prints:

```sh
cd ../josh-theme-<name> && pnpm install && pnpm josh start --yes --github --public --profile full
```

`josh start` adds kit's full tooling (`josh init`: lint, git hooks, CI), makes the first commit and creates the public GitHub repository. Then `pnpm build`, `pnpm test` and `pnpm josh run:board --theme <name>`.

The repository enables the `josh-theme` Claude Code plugin (`.claude/settings.json`), which carries the authoring skill.

## Publish to npm

The template's `package.json` carries `repository.url` (`git+https://github.com/<owner>/josh-theme-<name>.git`, the owner read from the project's `origin`) and a `prepack` that builds, so `pnpm pack` and `pnpm publish` ship `dist`. npm's trusted publishing needs `repository.url` to match the GitHub repository exactly.

Name: our themes use `@joshuafolkken/josh-theme-<name>` (`theme:new --scope @joshuafolkken`); `josh sync` hands `publish.yml` only to a `@joshuafolkken/` package already in the registry. Third parties may keep the unscoped name, but get no `publish.yml`.

Optional, once per GitHub account: Settings → Code security → "Automatically enable for new repositories" on for the vulnerability alerts and Dependabot items (self-hosted runners left off). `theme:launch`'s settings step applies kit's repository settings additively (`pnpm josh repo:apply --apply`) on every run anyway; the default covers only a repository never launched, and the time before its launch.

Then, at the repository root, `pnpm josh theme:launch` (`--dry-run` lists the steps left), and answer the browser approvals it opens. A run that stops resumes at the first step not done when run again. Its steps, each only while not done yet (the manual route, should a step fail):

1. Fast-forward `main` to `wip/<name>`; a kit devDependency installed from `.kit/` → `pnpm add -D '@joshuafolkken/kit@>=1.<minor>.0'` (the registry's latest minor), then `pnpm pkg set 'peerDependencies["@joshuafolkken/kit"]=>=<installed>'` (kit's `peer-floor-raise.ts`; `--save-peer` would save `^<version>`), build, test and commit. Every commit goes straight to `main` until `josh init` installs lefthook; after it, `prevent-main-commit` refuses commits on `main` → commit on a branch without a number, such as `kit-init` (a `123-…` branch makes commit-msg demand Issue `#123`).
2. `pnpm login`, run without safe-chain's proxy env (under it a browser login never finishes, `ERR_PNPM_WEBAUTH_TIMEOUT`; by hand, `command pnpm login`), the GitHub repository when there is none, push, labels.
3. The first release by hand (trusted publishing needs the package to exist): `pnpm publish --access public` (by hand, `command pnpm publish`), which opens a browser 2FA step too: press ENTER, approve in the browser.
4. `pnpm josh sync` for `publish.yml` (and `.github/`), committed and pushed; then kit's repository settings applied additively (`pnpm josh repo:apply --apply`).
5. The Trusted Publisher, by `npm trust github <package> --repo <owner>/josh-theme-<name> --file publish.yml --allow-publish -y` after `npm login` (npm keeps its own login), run from an empty temp directory; these npm commands are the one exception to pnpm-only (pnpm has no `npm trust`; `prompts/collaboration-workflow/operating-rules.md` → "pnpm-only"): inside the project npm fails `EBADDEVENGINES` (`theme:launch` runs it from one). By hand (or when its browser 2FA fails E404), on npmjs.com (the same setting `theme:launch` makes with `npm trust`; the form as filled for isac):
   - Publisher: GitHub Actions
   - Organization or user: `joshuafolkken`
   - Repository: `josh-theme-<name>`
   - Workflow filename: `publish.yml`
   - Environment name: empty (`publish.yml` sets no `environment:`; it uses `id-token: write`)
   - Allowed Actions: "npm publish" checked (settings made after 2026-09-03 default to stage publish only, and CI's `npm publish` then fails); no dist-tag needed
   - Save with "Set up connection".
6. `pnpm josh release`, the first publish through `publish.yml`. The Trusted Publisher needs no release to stay set: the package exists from step 3, and the next release of a merge that changes the package publishes through OIDC. On a fresh repository it plans the next minor (`0.2.0`) and releases even when the only merge since the version is an `ignore-for-release` CI merge: `pending` counts every merge since the version base; "Nothing to release" only when none follows it. `josh release` opens and merges the version-bump PR; the workflows do the rest: main's CI dispatches `auto-tag.yml`, which pushes the tag `v<version>`, starts `publish.yml` on it (npm through OIDC) and dispatches `production.yml` (merges the tag into the `production` branch, creating it the first time) and `github-release.yml` (the release notes, once Publish has succeeded). A package first published by hand has no tag, `production` branch or release notes until this first `josh release`. Every later release is the same command; do not bump the version by hand.

`josh release` always goes through the `production` branch (`production.yml` merges the tag; `docs/josh-commands-automation.md` → release flow): keep it in the theme repository.

## The package

- One theme = one npm package = one repository.
- Name it `josh-theme-<name>` or `@<scope>/josh-theme-<name>`.
- The theme's value is `<name>`. kit reads `<name>` from the package name to find the theme: the nearest `package.json` from the working directory (or the one in the directory `JOSH_BOARD_THEME_ROOT` names) — its own `name` first, so a theme repository finds itself, then its `dependencies` and `devDependencies`. Then each built `josh-theme-*` repository beside the project, so your theme sees its sibling themes to compare against, and kit beside it loads yours ([board-theme-install.md](./board-theme-install.md#theme-repositories-beside-your-project)).
- Declare `exports` pointing at the built JS (`"."`: `./dist/index.js`, no `.d.ts`): kit imports the theme by its package name, the theme repository's own included.
- Follow kit's conventions: the template's `tsconfig.json` extends kit's `tsconfig/base.json`, relative imports carry no extension, and `josh theme:build` bundles the sources into one file.
- Put kit in both `peerDependencies` (`>=1.<minor>.0`, no upper bound) and `devDependencies`; `josh adopt` and `josh propagate` keep both at that floor, raising it to the kit version the install left (`pnpm add -D @joshuafolkken/kit@<version>`, then kit's `peer-floor-raise.ts` runs `pnpm pkg set 'peerDependencies["@joshuafolkken/kit"]=>=<installed>'`: `pnpm add --save-peer` would save `^<version>`). Put `vitest` in `devDependencies`: the testing entry imports `vitest` from your install. Worked theme repository: `josh-theme-ghost`.
- pnpm 11 and later refuse esbuild's build script, which kit (it builds the web board with it) and `vitest` bring in, until you allow it: `pnpm approve esbuild` (pnpm 12, as its install output says; `pnpm approve-builds esbuild` on pnpm 11), or `allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml`.
- When kit loads your theme, `@joshuafolkken/kit/theme` is the loading kit, in the terminal and in the web board's bundle; your installed kit is used only by your own tests and builds.
- Publish built JS: Node does not strip types from `.ts` inside `node_modules`.

## Layout

All sources sit flat in `src/`, no subdirectories, each test beside its source.

| File               | When                                               |
| ------------------ | -------------------------------------------------- |
| `index.ts`         | Always: exports `ADDON`, its names written inline. |
| `theme.ts`         | When the factory is split out of `index.ts`.       |
| `sound.ts`         | When the sounds are split out of `index.ts`.       |
| `motion.test.ts`   | Always: kit's `motion_suite`.                      |
| `boundary.test.ts` | Always: kit's `boundary_suite`.                    |

Every other file takes a free one-word name for what it draws (`panel.ts`, `ring.ts`), and exports one object of that name.

## Export `ADDON`

The package exports one named `ADDON: ThemeAddon<'<value>'>`. The types come from the API entry; `motion_suite` from the testing entry (see "What you may import from kit"). Worked example: the `josh-theme-ghost` package (`src/index.ts`).

```ts
const ADDON: ThemeAddon<'ghost'> = {
	api: 1,
	value: 'ghost',
	aliases: ['gits', 'shell'],
	def: {
		intro: { line: ASSEMBLE.line, letter_ms: ASSEMBLE.letter_ms },
		sound: { palette: GHOST, letter: GHOST_LETTER, end: GHOST_END },
	},
	factory: run_board_theme_ghost.theme,
}
```

| Field               | Meaning                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`               | The version of this contract. Only `1` today (see "API version").                                                                                                                                                                                                                                                         |
| `value`             | The theme's development name. Must equal the package name's `<name>`. `JOSH_BOARD_THEME` in `.env` stores it.                                                                                                                                                                                                             |
| `aliases`           | Other names `--theme` accepts for the theme.                                                                                                                                                                                                                                                                              |
| `def.display`       | Optional display name. Demo mode's menu shows it and the header draws `josh-<display>`; `--theme` accepts it. Without it both show `value`. A display that is another theme's value or alias is refused (the add-on is skipped). kit sets the module's `board`; `def.name` and a `board` the factory returns are ignored. |
| `def.intro`         | The opening's line (`IntroDefinition`): `line`, and `letter_ms`, the pause after each letter its sound is timed by. Optional: `from_ms` (when the line starts typing) and `leads` (lines typed before it: `lines`, `hold_ms`, `gap_ms`).                                                                                  |
| `def.sound.palette` | A named `Palette` (`palette.name`): the sounds of NOTICE, ROW, the end of a PROGRESS, appearing and vanishing.                                                                                                                                                                                                            |
| `def.sound.letter`  | The `Sound` a letter types with. kit writes it as the typing loop WAV.                                                                                                                                                                                                                                                    |
| `def.sound.end`     | The `Sound` a line ends with. kit writes it as the typed-end WAV.                                                                                                                                                                                                                                                         |
| `factory`           | `ThemeFactory`: `(api: ThemeApi) => ThemeModule`. Takes the host's layout and helpers (`api`) and returns the theme to draw (`colors`, `draw`, optionally `opening`, `ending`, `moving`, `next_change` and more).                                                                                                         |

- kit writes the WAVs and names them by the sound's data and a digest of the add-on's code (`scripts/run/board/theme/run-board-theme-addons.ts` → `sound_name_of`), so a computed sound part (a function) renames them when it changes. Build sounds with the API entry's `beep` `hiss` `rest` `one` (`josh-theme-ghost`'s `src/sound.ts`).

## When kit loads it

- kit loads every add-on once, before the board's first frame (one top-level await in kit). It imports the package as resolved from the consumer's project (its `main` or `exports` default).
- Importing the add-on has no side effects. The add-on needs no top-level await of its own.
- An add-on that fails to load or to fit is warned of on stderr and skipped; the board starts without it (see "Failures").
- Usage and help list the theme values without importing any theme module (#9522). Values come from the package name (`josh-theme-<name>` → `<name>`).
- `ADDON.aliases` work with `--theme` once the add-on has loaded, but usage and help list values only. An alias that is a value or another theme's alias is warned of and ignored.
- The served board (`run:board --serve`) shows only add-ons bundled when it was built; it does not find installed add-ons at runtime. The project rebuilds it with `pnpm josh run:board:build` ([board-theme-install.md](./board-theme-install.md)).

## What you may import from kit

- Sources: the API entry `@joshuafolkken/kit/theme` only (`run_board_theme_addon_api`, the type `ThemeAddon` and others).
- Tests: the API entry and the testing entry `@joshuafolkken/kit/theme/testing` (`run_board_theme_addon_testing`).
- Beyond those: your own files, `vitest` and Node builtins only.
- Both entries ship built JS with types. The API entry does no I/O; the testing entry imports `vitest` from your `devDependencies`.
- kit's own themes import the entries' sources by path (`scripts/run/board/theme/addon/`); a theme outside kit imports the package paths.
- The API entry holds stateless helpers and constants only: each helper's result depends only on its arguments, and it holds no observable state (some keep an internal bounded cache). Anything stateful comes through the `api` passed to `factory`.
- It covers the grid's cells, styles and colors, panes and rings, banner letters and big digits, a retitled rule's lead, the typing clock, the NOTICE's trace and flash, the demo NOTICE's issue and text, and a palette's sounds as data.
- A palette's segments are `beep`, `hiss`, `rest` and `mix(first, second, weight)`: two segments sounding together, `weight` of the second; kit writes the WAVs.

## API version

- Write `api: 1`.
- kit skips, with a warning, an add-on whose `api` it does not support.
- `api` is versioned apart from kit's own version.

## Tests

- The motion check is one line. It replays 7 board sizes × every scene (`opening` `ending` `idle` `a` `i` `n` `p` `r`) through the real frame loop and expects every frame to keep every motion rule.

```ts
import { run_board_theme_addon_testing } from '@joshuafolkken/kit/theme/testing'
import { ADDON } from './addon'

run_board_theme_addon_testing.motion_suite(ADDON)
```

- `motion_suite` takes any add-on value: it draws the add-on's own factory alone, with its sound silent, and reads none of kit's built-in themes. A theme that throws fails the suite; only a live board drops to no theme.
- The boundary check is one line too: sources import only the API entry and their own directory; tests add the testing entry, `vitest`, `node:fs` and `node:path`.

```ts
import { run_board_theme_addon_testing } from '@joshuafolkken/kit/theme/testing'

run_board_theme_addon_testing.boundary_suite(import.meta.dirname)
```

- `theme:new` writes both as `src/motion.test.ts` and `src/boundary.test.ts`.
- To draw a single frame in a test, use the testing entry's `HOST` `fresh_grid` `state_at` `draw_at` `row_text` and `PEAK_TICKS`.

### Demo comparison

A theme that moved out of kit with rows in the confirmed demo keeps its demo checks.

- Take both from a kit that still has the built-in (kit `main` before the removal lands): the removal drops the theme's rows and gives its demo key to another theme.
- Its snaps: the lines of that kit's `scripts/run/board/theme/host/__snapshots__/run-board-theme-host-snaps.jsonl.gz` whose key starts with the theme's demo key there (its position in that kit's `BUILT_IN_THEMES`, from 1), gzipped into the add-on's own `src/__snapshots__/<name>-snaps.jsonl.gz`.
- Its rows: its `LEVELS` label and its `ALLOWANCES` mask from that kit's `run-board-theme-demo-allowance-fixture.ts`, copied into its test.
- The comparators read no file; the test reads the snaps and hands them in.

```ts
import { readFileSync } from 'node:fs'
import { run_board_theme_addon_testing } from '@joshuafolkken/kit/theme/testing'
import { expect, it } from 'vitest'
import { ADDON } from './addon'

const {
	check_problems,
	demo_factory_of,
	expect_demo_snaps,
	expect_level_at_edge,
	level_moved,
	snaps_of,
} = run_board_theme_addon_testing
const SNAPS = snaps_of(readFileSync(new URL('__snapshots__/magi-snaps.jsonl.gz', import.meta.url)))
const LEVEL = /CONDITION [A-Z]+|MAGI DELIBERATING|POWER CUT|RESULT \d\/3 PASSED/u

it('matches the demo snaps, its level at the edge', () => {
	expect_demo_snaps(demo_factory_of(ADDON), SNAPS, level_moved(LEVEL))
	expect_level_at_edge(ADDON.factory, SNAPS, LEVEL)
})

it('keeps every demo check', () => {
	expect(check_problems(ADDON.factory)).toStrictEqual([])
})
```

- `snaps_of(gzipped)` reads the JSON lines `{ key, text }`; `snap_mismatches` lists the differing snaps; `expect_demo_check` is the `check_problems` assertion. Types: `DemoSnap`, `SnapMask`, `SnapMismatch`.

## Performance

- Frames are capped at 125 fps (`scripts/run/board/run-board-frame-pace.ts`): about 8 ms per frame for the whole board, not the theme alone.
- Measure with `run:board --timing`, in the theme repository too (see "Dev loop in the theme repository").
- `motion_suite` checks the motion rules: a frame is written in one synchronized block; it writes no more than its changed cells cost; it does not keep writing more for no more changed cells; no frame lands more than one refresh off when it was due.

## Dev loop in the theme repository

kit, a `devDependency` of the repository, finds the repository's own package by its `name` and imports its built JS through `exports`.

1. Build to the JS `exports` names: `pnpm build` (`josh theme:build`, which bundles `src/index.ts` into `dist/index.js`), or `pnpm dev` (`josh theme:build --watch`) in a second terminal. Restart `run:board` after each build. `pnpm typecheck` and `pnpm test` check it.
2. Draw it with `pnpm josh run:board --theme <name>`.
3. Press `/` for demo mode, then the theme's key, by its place among the themes (`1`-`9`, then `t` `y` `u` …; the footer lists them).
4. Play IDLE, PROGRESS, ROW and NOTICE with `s` `a` `d` `w`; the opening and ending with `q` `e`.
5. Compare the look against `board:compare` goldens.
6. Measure frame time with `--timing`.

## Failures

The exact warnings and their fixes: [board-theme-install.md](./board-theme-install.md) → "Troubleshooting".

| Case                                    | What kit does                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Load error, no `ADDON`, contract misfit | Warns and skips the theme.                                                                                        |
| Unsupported `api`                       | Warns and skips it.                                                                                               |
| `value` differs from the package name   | Warns and skips it.                                                                                               |
| `value` collides                        | Warns and skips it. kit's own themes win, then the first package found (`dependencies` before `devDependencies`). |
| The theme throws when built or drawn    | The live board warns once, drops to no theme and keeps running.                                                   |

## Trust

An installed theme runs with the same rights as any npm package. There is no sandbox.
