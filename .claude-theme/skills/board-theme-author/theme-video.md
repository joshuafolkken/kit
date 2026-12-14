# From video

Read from `SKILL.md` → "2. Measure the original" (the user's workflow, 2026-11-27).

## Aim

- The whole screen reads as the work — ground, rules, typography, cursors, panel — not only the
  events.
- A theme built from memory came out far from the work: measure on frames.

## Sources

- Search for the videos yourself.
- Prefer no-commentary gameplay; for sound, effect-only uploads. A fan compilation with voice and
  music measures badly.
- Sound: search `<work> sound effects` first — effect-only uploads surface that way (the user's rule,
  2026-12-06).
- A fan-made re-design of the work's sounds or UI is not the original: skip it.
- Proposing reference scenes or videos to the user → the work's own footage; about 3 YouTube links
  per item, ranked by recommendation, each with `&t=`; prefer scenes viewers see or hear often (a
  rarely seen one leaves no impression).
- The user's link carries one time and their words another → measure both stretches, use the one
  that holds the sound, and report the mismatch (the user's rule, 2026-12-07).
- `yt-dlp`: an SDR stream (HDR gives wrong colors); 480p to survey; 720p or more only for a section
  studied closely; audio separately.
- Keep videos, frames and clips under `.josh/tmp/scratch/<work>-video/`, never in the repository.
  Delete them when the work is done.
- A video kept past two weeks or 512 MB → keep it outside `scratch/`, which kit prunes by age and size.

## Three passes

| Pass | Frames | Gives |
|---|---|---|
| Survey | One every 5 s, as contact sheets | Where the UI moments are |
| Scene | 4 to 8 a second over the 20 to 40 s found | The scene's parts, text and order |
| Motion | Every frame of one 1 to 3 s movement | Its steps and their times in ms ([motion](theme-motion.md)) |

- Before looking: `ffmpeg` `signalstats` per frame; list the largest color jumps with their times —
  they find transitions a 5 s sample misses.
- One read-only survey agent per video, in parallel. Each returns a timed list of UI moments, the
  transitions worth frame-by-frame study, and what it could not read.
- Run the surveys in the background on a light model and keep replies short: the user is not kept
  waiting on a survey.
- An agent's time can be wrong: confirm it on a full-size frame before using it.
- A scene recalled from memory: confirm it on a frame first.
- A notice shown 2 to 3 s: survey one frame a second; a 5 s sample misses it.
- Measure where the effect shows: a color change cannot be read in a dark scene.
- A blink, an appearance or any on/off pattern → read every frame of its life, never a sparse
  sample: a sample misreads the pattern (the user's rule, 2026-12-06).
- Before reading text or motion → check the source's real frame cadence: a 60 fps file may carry
  24 fps film, whose letters and motion arrive per film frame. Read text on the sharpest stream
  available and, where the camera is still, on the average of several frames (the user's rule,
  2026-12-06).
- Text on a frame not read in full → never invent it: draw the words read in full, show an unread
  word as dim marks of its length, and list them (the user's rule, 2026-12-06).

## What to look for

- UI the player sees often and remembers: the menu and its cursor, yes/no and choice lists,
  investigation or scan modes and the way the screen changes entering them, progress and analysis
  readouts, stamped text, the work's signature moment.
- Light-background screens count.
- A picture shown once in one scene is noted, never adopted for an effect
  ([what a theme carries](theme-rules.md) → "Events and showiness").

## Catalogue

- One HTML page in the scratch folder: per moment a thumbnail, a time link, one line, the board event
  it suits and the measured colors.
- The catalogue is deleted with the scratch folder: each part's code comment names its source
  (video id + second, confirmed on a frame). A part with no source is marked "added, confirmed
  <date>" (by the user) or "added, unconfirmed".
- Proposing or showing an effect or a sound: give its time link, never a description alone.

## Colors

- Read them from frame pixels: crop the part, scale it to 1×1. On a still → measure each part apart:
  a colon, a lamp or a label may differ from the digits beside it (the user's rule, 2026-12-07).
- Label each "measured" or "by eye".

## Sound

- First list every sound of the scene an effect reproduces, per on-screen action (mode entry and
  exit too), each with the frame that triggers it ([sound](theme-sound.md) → "The original's sound").
- Cut a clip per effect by time with `ffmpeg`.
- Measuring and building it: [fit](theme-sound-fit.md); checking it and handing it over:
  [check](theme-sound-check.md).

## Tooling

- `pnpm josh scratch:run` blocks child processes → run `yt-dlp` and `ffmpeg` from the shell.
- The scope hook refuses a shell function body, and a command substitution naming a file → a plain
  `for` loop and explicit names.
- Without `drawtext`, a contact-sheet tile's time is its index × the interval.
