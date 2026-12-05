# Time, motion and the frame rate

Read from `SKILL.md` → "3. Build it in kit" before building or changing an effect's motion, period or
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

## Moving

- An effect that moves between ticks says so — `moving` on its `ThemeModule` or `ThemePart` — for
  exactly as long as something moves; the theme layer spaces the frames up to the ceiling.
- While it moves, the whole effect moves smoothly: hold no part of it on the tick to save writes or
  frames, and propose no lower frame rate for load — the board need be steady only on a lightly
  loaded machine.
- A pattern, not a motion — a flicker re-rolled each tick, a blink's period — keeps its own period;
  it does not speed up with the frame rate.

## Steps in space

- Check an effect's step in space as well as in time: a gauge, bar, band, wipe or line that moves
  several cells or rows a step (a lamp's width, rows a tick, a rounded length).
- With smoothness on, move it by the finest unit its own glyphs allow — a cell, a row.
- Below a cell or row needs another glyph family (partial blocks) or look → offer it with what it
  would look like, and ask.
- A block that is the effect's design unit and cannot divide without changing the 20 fps look →
  leave it and list it in the report.

## The 20 fps mode

- Smoothness off — demo mode's `f` (`f SMOOTH` in the footer), and `JOSH_BOARD_MAX_FPS=20` draws the
  same frames — rounds the theme's time down to the tick. It stays, for load.
- With smoothness off, every frame equals what the effect drew before any change: a look added later
  (a fade, a gradient, a finer motion) never shows there. A blink given a fade still shows only off
  and on.
- So a look added between ticks takes the old value at every tick boundary and fills only between
  them: a fade into "on" ends on the boundary where the light used to switch on, it does not start
  there.
- A look that cannot (a fade longer than a tick, a changed speed) → stop and ask before building.

## Changing a look or a pace

- A change of look or speed (a flash given a fade, another pace) is decided one at a time against the
  current look; the current look stays the default until the user chooses.
- Typing: a letter every 50 ms by default. The pace is a setting a theme, an event or an action may
  change, not a fixed rule; letters that fall in one tick appear one at a time across it.

## Check and report

- Smoothness off → every theme's output identical to before the change.
- Smoothness on → only the intended effect differs.
- State both in the report, with what you compared (`board:replay` goldens, a replay's hashes).
- For each effect converted, its step before and after (cells or rows a step), and each coarse
  block left with why.
