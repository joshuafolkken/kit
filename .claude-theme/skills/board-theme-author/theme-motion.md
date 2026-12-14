# Time, motion and the frame rate

Read from `SKILL.md` → "3. Build it" before building or changing an effect's motion, period or
pace (the user's rules, 2026-12-05). Simplicity first: `CLAUDE.md` → "Communication".

## Time

- An effect reads the theme's continuous time, `state.time` (ticks with their fraction;
  `ThemeState`, `run-board-theme-host-types.ts`), or the whole tick, `state.tick`. It never knows the
  frame rate.
- Decide nothing from the frame ceiling: no constant restating it — no frames a tick, no frame time in
  ms, no fps. Its one source is `JOSH_BOARD_MAX_FPS` (default 125) → `MIN_FRAME_MS` in
  `run-board-frame-pace.ts`; it may be raised, or held to 60 or 20, and the effect looks right at each.
- The 50 ms tick is one period among others, not the unit everything is written in. A motion, a
  period or a typing pace takes the time that suits it.
- An effect tied to an event → its channel's own `age`, `lapse`, `time`, `tick`, and `start_tick` for
  seeds and tables (`Channel`, `run-board-theme-host-types.ts`; `aged` in
  `run-board-theme-host-state.ts`) — never `s.tick` less its start, nor the run's lapse. Smoothness on,
  an event starts at its own moment; off, on its tick (`run-board-theme-run.ts` → `ticks_in`).

## Moving

- An effect that moves between ticks says so — `moving` on its `ThemeModule` or `ThemePart` — for
  exactly as long as something moves; the theme layer spaces the frames up to the ceiling.
- While it moves, the whole effect moves smoothly: hold no part of it on the tick to save writes or
  frames, and propose no lower frame rate for load — the board need be steady only on a lightly
  loaded machine.
- Smoothness first (the user): convert every motion that can be; a heavy one too, reported with its
  numbers. One that keeps `moving` true through idle draws the idle
  board at the ceiling: report that too.
- A pattern, not a motion — a flicker re-rolled each tick, a blink's period — keeps its own period;
  it does not speed up with the frame rate.

## A period of its own

- A period not the tick's (80, 75, 70, 45 ms, 560/350) is not read through the tick and sets no
  `moving`: read it with `step_of`, and return its next step (`step_after`) from
  `next_change?: (s: ThemeState) => number` on `ThemeModule` / `ThemePart` — ticks as `s.time`,
  Infinity while nothing changes. The arithmetic lives only in `run-board-theme-host-state.ts`
  (`ms_of`, `step_of`, `step_after`). The layer wakes at the earliest of the tick, the spinner and
  that; smoothness off, at the tick.
- `moving` for continuous motion; `next_change` for steps at known moments, a slow motion whose
  picture changes only when an edge crosses a cell included.
- Never write a frame rate into an effect to limit it; to draw less often, declare when its picture
  changes.
- An effect that re-derives a glyph the host lays (spinner, frozen ring) reads the host's `s.time`,
  not the tick (rk800's `still_rings` flickered).

## Steps in space

- Check an effect's step in space as well as in time: a gauge, bar, band, wipe or line that moves
  several cells or rows a step (a lamp's width, rows a tick, a rounded length).
- With smoothness on, move it by the finest unit its own glyphs allow — a cell, a row.
- Rows do not split: between ticks switch the rows one at a time, each at its own moment.
- Below a cell or row needs another glyph family (partial blocks) or look — another bar width,
  following a value continuously so boundaries differ → build none; offer each with what it would
  look like, and ask.
- A block that is the effect's design unit and cannot divide without changing the 20 fps look →
  leave it and list it in the report.

## The 20 fps mode

- Smoothness off — demo mode's `f` (`F SMOOTH` in the footer), and `JOSH_BOARD_MAX_FPS=20` draws the
  same frames — rounds the theme's time down to the tick. It stays, for load.
- With smoothness off, every frame equals what the effect drew before any change: a look added later
  (a fade, a gradient, a finer motion) never shows there. A blink given a fade still shows only off
  and on.
- So a look added between ticks takes the old value at every tick boundary and fills only between
  them: a fade into "on" ends on the boundary where the light used to switch on, it does not start
  there.
- Exception: with smoothness on, a background wash is not rounded to steps of 6 (commit
  6e58bd87e), so at a boundary its colour may differ from the off picture by up to 3 of 255. With
  smoothness off it stays byte-identical.
- Exception: a ROW's newest three letters ease back over `ROW_SETTLE_TICKS` after typing (commit
  791803632); smoothness off they snap. The check's list: `tools/board/board-smooth-exceptions.ts`.
- An unrounded wash that costs more than it shows → the theme rounds its own:
  `run-board-theme-skynet-vignette.ts` (`stepped`).
- A motion that begins right after another ends starts at the boundary where the earlier picture has
  closed, so its first tick has no jump (codec's and magi's endings).
- A value stepped per tick (quarters, tenths) fades linearly toward the next boundary's step (flux's
  thaw); a length in blocks takes the tick's cell count at each boundary, one cell at a time between
  (flux's `rule_reach`).
- A look that cannot (a fade longer than a tick, a changed speed) → stop and ask before building.

## Changing a look or a pace

- A fade after a flash, the codec dissolve and the `v` check key were built, seen and dropped (the
  user's decision, 2026-12); do not build them for every theme or propose them again.
- A change of look or speed (a flash given a fade, another pace) is decided one at a time against the
  current look; the current look stays the default until the user chooses.
- Changing an existing effect's length → propose it before changing it. An added effect may lengthen
  its event (the user's rule, 2026-12-13).
- Typing: a letter every 50 ms by default. The pace is a setting a theme, an event or an action may
  change, not a fixed rule; letters that fall in one tick appear one at a time across it.
- An effect reproducing a scene → its letters and motion at the original's own moments, between
  ticks where they fall there, not the board's pace ([finishing](theme-finish.md) → "Reading").
- An event reproducing a scene → the scene's own length and staging, the board's earlier length does not bind; a short
  sound → the event is shortened to it. A sound and the picture moment it marks (a shot ↔ the item's light) read one
  constant, either way, so moving one moves the other, the picture's knots kept in order. Before moving a cue off the
  original's time → learn what the moment is in the game (CONTINUE pressed → shot → item brightens) and move all its
  picture parts with it (the user's rules, 2026-12-07, 2026-12-13).
- A readout and a lamp driven by one value → they change on the same tick: truncate, never round, a
  readout that must not show its top value early; no spring or lag across the threshold
  (`readout_of`, `run-board-theme-flux-motion.ts`; the user's rule, 2026-12-07).
- Setting or typing at a pace → `ThemeModule.letter_ms`, `letters_at`, `typing_ticks`
  (`run-board-theme-host-state.ts`).
