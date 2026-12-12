# Place a theme by kit's layout and check it

Read from `SKILL.md` → "3. Build it in the add-on repository" and "5. File the Issue once the user
decides". The theme is an add-on package; kit's layout (handed to its `factory`) places it.

## What is right

- The look (drawings, colors, motion, timing) is the one measured from the original and confirmed by
  the user on the live board. Kit shows it without dropping a cell; "about the same" is not done.
- A child that takes a confirmed look's drawing keeps its shape: no rebuild, no simplification, no
  lookalike.
- A theme rebuilt takes the new effects whole; delete the code of effects no longer used.
- **Places are kit's, not one frame's.** The live board differs from any single frame (folding marks
  on rules, any lane count, folded sections). Find each place from kit's layout (the section
  headings' rows, the areas, the lanes' rows, the header's columns) and the cells' roles, never from
  a frame's text or row numbers.
- Changes the user decides after confirming the look are deliberate differences: keep them as a list.

## Layout rules

- The header's first column has a minimum width; the board name's length moves nothing.
- Naming the board or the menu entry → `docs/board-theme-authoring.md` → `def.display`.
- The pinned right column is fixed; the notice text stops short of it.
- Folded sections and a small terminal keep the theme's look (colors, capitals, name, marks, spinner,
  level readout, rule effects, header). Only area effects skip where there is no room, never half
  drawn. Only a terminal without 24-bit color falls back to no theme.
- Theme effects draw while the run is stopped; only the spinner follows the run.
- Capitals keep links.
- A new mark on the board → no colour of its own: it takes the style of an existing part of its row
  or rule, so every theme restyles it unasked (the fps mark: `run-board-render-throughput.ts`).
- Switching themes shows only the chosen theme from the next frame (the base redrawn at once).

## Check it

- Report something as fixed only after drawing it on bases of the real board's shape. Code written or
  a match on one base is "unchecked".
- Bases, at least: three lanes all open, no lane, folded sections, the run stopped.
- Compare with the look the user confirmed: same theme, same event, same frame, every row, text and
  each cell's color. Compare OPENING, ENDING and the normal display outside demo mode too.
- A match on one base proves nothing about the others; check each.
- Report in parts: "place and text checked, color checked as far as the tool shows, motion and sound
  unchecked".
- When the user's eyes and your reading disagree, the eyes are the fact: find the cause in code.
- Read a video as frames (`ffmpeg -vf fps=2`); a side-by-side recording may be out of sync.

## Demo mode (hidden, inside the live board)

- `/` enters and leaves it. In demo mode the frame ends on the demo footer (the theme picked, what
  plays, every key) in place of the legend and the footer: `scripts/run/board/run-board-demo-footer.ts`.
- A theme's `playing` (`ThemeModule`, `run-board-theme-host-types.ts`) is checked by
  `scripts/run/board/theme/run-board-theme-playing.test.ts`.
- Keys: `0` none, then the themes by their place (`run-board-demo-keys.ts` → `THEME_KEYS`; the footer
  lists the letters' works on its second keys row), `s` IDLE, `a` PROGRESS, `d` ROW, `w` NOTICE, `q` OPENING, `e` ENDING.
- Switches, each redrawing at once (`run-board-demo-switches.ts`): `f` smoothness
  ([motion](../../../.claude-theme/skills/board-theme-author/theme-motion.md) → "The 20 fps mode"); `c` steps the frame ceiling through its stops — the
  footer lists every stop, the one in force lit; leaving demo mode keeps it.
- No theme, smoothness on: `w` / `a` / `d` type the sample NOTICE / PROGRESS / ROW in with a cursor
  where the real board types them (`run-board-demo-typed.ts`).
- No theme, smoothness on: a new row, NOTICE and PROGRESS appear one letter at a time, with a cursor at
  the end while typing. A header row is cut at the screen width with `…`, smoothness off too.
- The served page: the menu's FPS entry under Full screen steps the same ceiling, in demo mode or out,
  and keeps the menu open (`run-board-serve-controls.ts`).
- The throughput rule carries the ceiling in force after its label (`125 fps`), as the rule's own
  text, where the rule has room (`run-board-render-throughput.ts`).
- The footer's last row is the last second's frames: `125 fps · 120 drawn · 0 lost · frame 1.6 ms
  (max 4.3)` — the ceiling less the frames lateness cost, frames drawn, frames lost, frame time.
- It enters on the current theme's IDLE. Leaving on another theme keeps it and saves it to `.env`
  (`JOSH_BOARD_THEME`).
- With no lane, sample lane rows show the ROW; folded LANES open while in demo mode and return after.
- Sample text types to the field's full width.
- Sound: the key's effect sounds, the real events behind it do not ([sound](../../../.claude-theme/skills/board-theme-author/theme-sound.md)).
- There is no separate demo command: check the look in demo mode on the live board.

## Viewing the add-on

- Run in the theme repository (`pnpm build` first; restart after each build) → `pnpm josh run:board
  --theme <name>` loads the repository's own package and the built `josh-theme-*` repositories beside
  it ([authoring](../../../docs/board-theme-authoring.md) → "Dev loop in the theme repository").
- Run from a kit work tree → `pnpm josh` resolves its dependencies from the checkout's `node_modules`,
  and `run:board --theme <value>` shows the running runs (measured 2026-11-26).
- Handing a view command → `cd <work tree> && pnpm josh run:board --theme <name>` in one
  code block copied whole, no `--serve` (the user's preference, 2026-12-08). Served
  (`run:board --serve <port>`) → it needs the work tree's own built bundle; quote
  `pnpm josh worktree:seed`'s last line (`.claude/agents/producer.md`), with the terminal board's
  command (`pnpm josh run:board`) from the same work tree beside it, so the two compare.
- Handing the user a `run:board` command to listen to or try a theme → no `--serve`: it does not
  start right that way (the user's report). The block it goes in:
  `prompts/collaboration-workflow/principles.md` → "concise-reply".
