# Installing and removing a run:board theme

Using a `run:board` theme distributed on npm in a project that uses kit. Writing one: [board-theme-authoring.md](./board-theme-authoring.md).

An item marked "Not built yet (S…)" does not work yet; the step in brackets builds it. Finding a theme from its package is itself Not built yet (S4c).

## Install

1. `pnpm add -D josh-theme-<name>` (scoped: `@<scope>/josh-theme-<name>`).
2. Select it: `pnpm josh run:board --theme <name>`, or `/` for demo mode and the theme's key.

## After installing, removing or updating

kit does not detect a theme installed later. Each time:

- Terminal board: restart `run:board`.
- Web board (`run:board --serve`): it shows only add-ons bundled when it was built and does not find installed ones at runtime.
  1. Run `<web build command (S5')>` — Not built yet (S5').
  2. Restart the server.

## Remove

1. `pnpm remove josh-theme-<name>`.
2. Restart as in "After installing, removing or updating" (the web board: build first).

## Troubleshooting

`run:board` stops at start with `theme add-on not loaded: <value>`: the theme `<value>` is listed but its add-on did not load. Reinstall or update the theme, or pick another with `--theme`. Still failing: report it to the theme's author.

The warnings below and what follows them are Not built yet (S4c).

| Symptom                                      | Cause                                                 | Action                                                                                   |
| -------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| A load-error warning; the theme is missing   | The package is broken or does not fit this kit        | Update the theme. Still failing: report it to the theme's author.                        |
| An unsupported `api` warning                 | The installed kit cannot read the theme's API version | Update kit or the theme so their versions match.                                         |
| A value-collision warning                    | Same value as a kit theme or a package found earlier  | `pnpm remove` the one you do not use. A clash with a kit theme: report it to the author. |
| The board switched to no theme while drawing | The theme threw during draw                           | Update the theme. Still failing: report it to the author. The board keeps running.       |
| Installed but cannot be selected             | Not restarted, or the web board not rebuilt           | Follow "After installing, removing or updating".                                         |

An installed theme runs with the same rights as any npm package. There is no sandbox. Install only themes you trust.
