# Reproducing the original

Read from `SKILL.md` → "2. Measure the original". The user's rules (2026-11-28); where an older rule
of [what a theme carries](theme-rules.md) collides with these, these win.

## Three stages

A theme is an homage: recognisable at a glance as inspired by the work, with the user's own touches.
A faithful reproduction is a working step, never the finished theme.

| Stage | Do |
|---|---|
| 1. Study | In the work tree, measure the original on video and bring look and sound as close as possible. Add no invention of your own — else the result comes out unlike the work. Everything below is this stage's method |
| 2. Finish | The user adds touches that differ from the original: on-screen wording, sounds, effects. List the parts still verbatim (the original's wording, for the user to replace; a sound still on the original's measured values or note sequence, for the user to judge — [sound](theme-sound.md) → "The original's sound"). Propose nothing unasked; add only what the user directs |
| 3. Land | File the Issue only after stage 2: `SKILL.md` → "5." |

- Study and finish happen in the work tree only. There the original's names and wording stay: the
  reproduction is study material, never the product.
- What lands on main is the finished theme: an original theme inspired by the work, after the user
  replaced every title, coined name and signature phrase and added their own touches. Who replaces,
  and what may stay on the user's decision: [finishing](theme-finish.md) → "Wording".

## Inspired by the original

The user's rule (2026-12-06), for look and sound alike: an arrangement or homage imitates the original
first, then arranges it. Name, for every part, the original part it imitates or derives from and what
was changed (pitch, length, count, envelope, level, colour, timing). A part without that derivation is
no arrangement → rebuild it from the original or remove it.

- Imitating an original → reproduce exactly what a console can: speed and timing, colours (24-bit,
  from frame pixels), the order and place of actions, text, blink patterns; arrange only what the
  character grid cannot show (pixel detail, translucency, sub-cell motion, the picture), naming each
  arrangement and how it keeps the original's feel. The medium is the only allowed cause of a loss
  (`SKILL.md` → "2. Measure the original"); sound and staging are never cut down by choice (the
  user's rule, 2026-12-06).
- An effect reproducing a scene longer than the effect → lengthen the effect to the original's length;
  the event's usual length does not bind it. Never cut the scene's actions or sounds to fit (the
  user's rule, 2026-12-06).

## One event, one scene

- An event reproduces ONE continuous scene of the original with its sounds — entry → action →
  completion — never a collage of parts from separate scenes. (rk800's ROW was assembled from three
  scenes; the user did not recognise it.)
- A mode the original enters and leaves inside the scene (scan, investigation, focus) → show its
  entry and its exit, each over the whole screen, as the original does.
- A screen-wide colour or light effect → the board's own cells carry it as a translucent pane
  (background and text colour mixed toward the effect's colour), never opaque blocks or glyphs
  over the text (`scripts/run/board/theme/rk800/run-board-theme-rk800-mode.ts`).
- A prop grown across the events, a whole-screen touch, an act before or after the main effect, a
  second quiet effect → only where the original has it at that moment. Thickness comes from the
  scene reproduced at length and in detail, never from added acts.
- A scene longer than its event → the effect takes the scene's length ("Inspired by the original");
  keep the order and the proportions of the gaps.

## Auditing a theme

1. Inventory every drawn part and every sound: what, where in the code, which event, its source.
2. Class each:

| Class | Meaning | Do |
|---|---|---|
| Reproduced | Confirmed on a frame or a measurement | Keep; name the source |
| Mapping (not invention) | The board's data in the original's layout, or the original in characters | Keep; name the source |
| Invented | No source | Change into what the original shows at that moment |
| Degraded | Sourced, unreadable as the original | The same |

- A picture unreadable as the original at the board's size → dropped, not approximated.
- The original shows nothing there → remove the part; never substitute another idea.
- A part emptied of its content (a box without its text) → remove or replace it; keep no shell.
- A removed part must not leave its area thin → the same scene's other elements take the space, at
  the original's density and motion (ROW's area: [rules](theme-rules.md) → "Events and showiness").
- A measurement not yet made → leave the part, list it "pending measurement".
- Wanted but unsourced → never add; it waits for the finish stage.

## Sound

- The original is silent for an action (rk800: a tick passed, the wall appearing) → no sound.
- A scene with no per-letter sound → its event's typing trill is off (`Palette.progress_untrilled`).
- Levels: keep the measured relative levels between one scene's sounds; scale the event's track to
  that event's level ([sound](theme-sound.md) → "Loudness"), so PROGRESS < ROW < NOTICE holds.

## The closing list

After changing a theme, end the reply with:

1. A table, one row per changed part: scene / event → the part before → class → what it is now and
   the original moment it reproduces (a time link) → files.
2. The parts left alone, each with its source.
3. The parts pending measurement.
4. The parts undecided, each with why.

Reporting on an effect that reproduces a scene → three lists: reproduced as measured; arranged
because the terminal cannot (what, and how it keeps the feel); departing by choice (the user's rule,
2026-12-06).
