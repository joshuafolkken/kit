# Installing and removing a run:board theme

Using a `run:board` theme distributed on npm in a project that uses kit. Writing one: [board-theme-authoring.md](./board-theme-authoring.md).

## Install

1. `pnpm add -D @joshuafolkken/josh-theme-<name>` for kit's own add-ons; another publisher's is `josh-theme-<name>` or `@<scope>/josh-theme-<name>`. `<name>` is the theme's value, not an alias.
2. Web board only: `pnpm josh run:board:build`, then restart `run:board --serve`.
3. Select it: `pnpm josh run:board --theme <name>`, or `/` for demo mode and the theme's key.

kit finds a theme by its package name: the nearest `package.json` from the working directory's own `name`, then its `dependencies` and `devDependencies`; `JOSH_BOARD_THEME_ROOT=<directory>` names another project. kit then reads each `josh-theme-*` directory beside the project as a project of its own, so a theme repository checked out there is found without installing it. A package reached both ways is found once; an installed theme wins over a checkout of the same value beside the project, which is skipped with a warning. The theme's value is `<name>`. Demo mode and the web menu list kit's own themes in a fixed order — a missing one skipped — then every other theme by its value; demo mode's keys follow that order, and a theme past the last key is picked by `--theme` or the web menu only. Its aliases (`ADDON.aliases`) work with `--theme` once the board has started, but the usage and help list values only.

## Theme repositories beside your project

Put theme repositories beside your project (for example `~/Development/josh-theme-*` beside `~/Development/kit`) and build them; `run:board` finds them all, with no install and no setting. A theme repository sees the themes beside it the same way. A theme with no build is skipped with `it cannot be loaded (…)`. A git worktree looks beside its main checkout, so it finds the same themes as the main checkout.

## After installing, removing or updating

kit does not detect a theme installed later. Each time:

- Terminal board: restart `run:board`.
- Web board (`run:board --serve`): it shows only add-ons bundled when it was built and does not find installed ones at runtime.
  1. Rebuild it: `pnpm josh run:board:build`, in the project (or with the same `JOSH_BOARD_THEME_ROOT`). It bundles the add-ons the terminal board loads, prints the same warnings for skipped ones, and ends `run:board:build: web board built with <packages> in <directory>`.
  2. Restart the server.

The build goes to the project's `.josh/tmp/board-web/` (git-ignored, kept by the `.josh/tmp/` prune), never into kit's install in `node_modules`. The server reads it first and falls back to kit's own web board, without add-ons, where there is none.

After a kit update the build no longer matches kit. The server then serves kit's own web board and warns once on stderr: `run:board: the web board in <directory> was built for another kit build; …`. Rerun `pnpm josh run:board:build` and restart the server.

## Remove

1. `pnpm remove <package>`, the name it was installed under.
2. Restart as in "After installing, removing or updating" (the web board: build first).

## Troubleshooting

kit warns on stderr and starts without the theme. Each warning starts `run:board: skipped theme add-on <package>: `, then one of the reasons below.

| Warning (after the package name)                                   | Cause                                                     | Fix                                                                            |
| ------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `it cannot be loaded (<error>)`                                    | The package is not installed, or it throws when imported  | Reinstall or update the theme. Still failing: report it to the theme's author. |
| `it exports no ADDON`                                              | The package does not export `ADDON`                       | Update the theme. Still failing: report it to the theme's author.              |
| `api <n> is not supported (this kit reads api 1)`                  | The installed kit cannot read the theme's API version     | Update kit or the theme so their versions match.                               |
| `its ADDON does not fit the add-on contract (ADDON.<path>: <why>)` | The package's `ADDON` is broken or does not fit this kit  | Update the theme. Still failing: report it to the theme's author.              |
| `its value "<value>" is not "<name>", the name its package gives`  | `ADDON.value` differs from the package name's `<name>`    | Report it to the theme's author.                                               |
| `the theme "<name>" is kit's own`                                  | Same value as a kit theme; kit's own theme wins           | `pnpm remove` the package, or report the clash to its author.                  |
| `the theme "<name>" is taken by <package>`                         | Same value as a package found earlier; the first one wins | `pnpm remove` the one you do not use.                                          |

Other symptoms:

| Symptom                                                                                           | Cause                                         | Fix                                                                                |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| `run:board: theme add-on <value>: alias "<alias>" names <other>; ignored`                         | The alias is a value or another theme's alias | `--theme` the value instead. Report it to the theme's author.                      |
| `run:board: theme "<value>" threw while drawing (<error>); the board shows no theme`, warned once | The theme threw while built or drawn          | Update the theme. Still failing: report it to the author. The board keeps running. |
| Installed but cannot be selected                                                                  | Not restarted, or the web board not rebuilt   | Follow "After installing, removing or updating".                                   |

An installed theme runs with the same rights as any npm package. There is no sandbox. Install only themes you trust.
