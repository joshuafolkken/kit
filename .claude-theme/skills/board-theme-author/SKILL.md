---
name: board-theme-author
description: Write a `run:board` theme add-on (`josh-theme-<name>`) from the original measured on video — its look, motion and sound, shown on the live board's demo mode. Read it unasked before proposing, building or changing a theme's look, motion or sound in a theme repository.
---

# Write a run:board theme

A theme is an add-on package, `josh-theme-<name>`, in a repository of its own: `pnpm josh theme:new
<name>` writes one beside the project. The package's shape, `ADDON` and its tests: kit's guide,
`node_modules/@joshuafolkken/kit/docs/board-theme-authoring.md`.

| Read | When |
|---|---|
| [What a theme carries](theme-rules.md) | Deciding a theme's items, events, places, timing, names |
| [Motion](theme-motion.md) | An effect's time, motion, period or pace; the frame rate |
| [Sound](theme-sound.md) | Deciding and building its sounds |
| [From video](theme-video.md) | Finding and measuring the original's look and sound |
| [Fidelity](theme-fidelity.md) | The three stages; a scene; auditing; the closing list |
| [Finishing](theme-finish.md) | The finish stage: wording, reading time, placing, working |

The order: the theme is built in its repository → the live board's demo mode shows it (`/`, the
theme's key, `s` `a` `d` `w` `q` `e`) → its tests check every board size and scene.

## 0. Show the change

- Before proposing a look change, unasked:
  - It moves → the live board's demo mode, from the theme repository (step 4).
  - It does not move → a `printf` command in the reply that prints the frame before and after the
    change, for the user to paste into a terminal — you cannot see the screen.
- Base the `printf` on a real colored frame, taken afresh for each proposal, never a hand-drawn board:
  `FORCE_COLOR=3 pnpm josh run:board --once --theme <theme> > .josh/tmp/scratch/<theme>-frame.ans`.
- Skip it for a fix that only restores the existing look.

## 1. Pick the subject

- Decide every item of [what a theme carries](theme-rules.md) → "Checklist" before asking for approval.
- Names of the work as text on the board → [finishing](theme-finish.md) → "Wording". No asset
  file and no recorded sound of the work in the repository ([sound](theme-sound.md)).
- A logo: an exact copy of the work's logo in the repository is the user's call per theme — ask. A
  plain mark drawn in characters needs no asking.

## 2. Measure the original

- The study stage ([fidelity](theme-fidelity.md) → "Three stages"): reproduce the original
  faithfully: invent no element, shape, motion, value or sound. A degraded copy is not acceptable
  ([fidelity](theme-fidelity.md) → "Inspired by the original").
- An addition of our own → none: such touches are the user's, in the finish stage.
- Find and read the original yourself from video: [from video](theme-video.md). Do not ask the user
  for timestamps or screenshots.
- Write down colors (hex), characters, speeds and the order of motion. Keep only the numbers.
- What you could not confirm on a frame is written "unconfirmed", never filled from memory.
- Copy the text, order, colors and layout an image shows as they are. Report what you filled in from
  memory or invention.
- A terminal draws no true curve: line characters are smooth but thin, blocks bold but square — let
  the user compare both.

## 3. Build it

- In the theme repository: `pnpm dev` keeps `dist` built while the board runs.
- Decide yourself how what you found maps to IDLE / PROGRESS / ROW / NOTICE / OPENING / ENDING and
  the ground look, and build. The user reviews the result, not a menu of options.
- Time, motion, periods and paces: [motion](theme-motion.md).
- Name each part's source in its code comment: [from video](theme-video.md) → "Catalogue".
- Sound: decide it by waveform values ([sound](theme-sound.md)).
- `pnpm test` runs the motion check over every board size and scene, and the boundary check: the
  theme imports kit's theme entry alone.

## 4. Show it

- Every reply: the one view command alone in its code block, no trailing comment —
  `cd <theme repository> && pnpm josh run:board --theme <value>`; then `/`, the theme's key and
  `s` `a` `d` `w` `q` `e`.
- A proposal is built, not described in words: the theme has free variant slots (codec's
  `JOSH_BOARD_CODEC_SOUND=2` / `3`) → build each proposal on a free slot for the user to compare by
  eye and ear; leave the slot the user approved unchanged. A decision put to the user names the scene
  and the effect in plain words, never a pile of numbered proposals to decode.
- Write "behavior checked, look unchecked"; for sounds, "unchecked by ear". You see neither color nor
  motion: check places on a text capture and say which parts you checked.
- Describing an effect to the user → read the code that draws it first and describe what it draws,
  never an assumed look.
- Take fixes as "the theme's key and the event's key". When an instruction reads two ways, say how
  you read it and go on.
- Report every departure from the original or the brief and every value chosen to fill a
  measurement gap; list an addition already built apart.
- Before a change the user "may revert", keep a copy of the current version under another name.

## 5. Land it

- Only after the finish stage ([fidelity](theme-fidelity.md) → "Three stages"), when the user says so.
- Before it: search the theme's sources and tests for every name on the replace list
  ([finishing](theme-finish.md) → "Wording"), letter-spaced forms too → 0 hits. A name kept on the
  user's decision → list it with the reason.
- `pnpm test` and `pnpm build` pass. Publishing the package is the user's call.

## Working rules

- Gather the points the user finds by eye and hand them over as one piece of work.
- Two defects of one shape → stop fixing one at a time; find that shape in every part of the theme.
- Read a request no wider than it is: fixing a value shown as `--` changes no effect.
