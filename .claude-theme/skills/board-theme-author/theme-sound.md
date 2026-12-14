# A theme's sounds

Read from `SKILL.md` and [what a theme carries](theme-rules.md). You cannot hear: decide sounds by
waveform values (pitch, length, peak, order), check the play calls' count and timing and the values,
and write "unchecked by ear". The user listens and adjusts.

## Rules

- Showiness by ear follows the screen: PROGRESS < ROW < NOTICE in the number, length and loudness of
  sounds.
- Every theme has its own sounds; never reuse another theme's. No theme sounds too (its look stays).
- A notice plays its theme's call only — never the shared cue on top of it.
- Two sounds overlap → only where the source overlaps them: a bed starts after the start sound has
  ended; an end sound plays after the typing, into silence; a part's last sound does not start under
  another (the user's rule, 2026-12-07).
- Each sound plays at a fixed moment on the event's timeline; a one-time sound plays once however
  many frames are skipped.
- The sound switch (`s`, or a click on the header's 🔊 / 🔇 or the key line's `s: sound`) silences
  every sound.
- In demo mode the effect a key starts sounds; the real events behind it do not.
- No recorded file: every sound is a computed waveform.

## Per event

The table is the default shape for an effect that reproduces no scene.

| Event | Sounds |
|---|---|
| PROGRESS | Quiet. A reproduced scene: its own sounds, action by action. Else typing, and a typed end if the theme has one. No start sound |
| ROW | Typing, plus a start, a sound while it types (on the screen's beats: a digit settling, a frame closing, a blink) and a typed end |
| NOTICE | Call → typing → a bed rising in pitch and pace to the peak → the peak → a sound on each blink, the bed between → a close. Something sounds until the effect ends |
| OPENING | Typing and a typed end where it types; a bed elsewhere; one sound as the board appears |
| ENDING | The bed sinking and slowing; one sound as the screen goes |
| IDLE | Silent |

- An effect that reproduces a scene → the scene's own sequence of sounds wins over this shape, and
  their relative levels win over the per-sound figures of "Loudness" (its balance line); the event's
  overall level, PROGRESS < ROW < NOTICE and IDLE silent still hold (the user's rule, 2026-12-06).
- An effect reproducing a scene → that scene's sounds only: a sound the source does not have there
  (a call, a close, a bed, a blink sound) is taken out, not kept "for the shape"; a moment the
  picture still moves in silence → report it with the option, never fill it, rule C included (the
  user's rule, 2026-12-07).
- With no scene reproduced, the bed is quieter than the call and typing: start near half the call's
  peak.
- No theme shows text at once, so it plays one short sound as each event shows, not a typing loop.

## The original's sound

The user's rules (2026-11-27, 11-28, 11-29); the study, finish and land stages
([fidelity](theme-fidelity.md) → "Three stages"):

| Kind | Rule |
|---|---|
| Sound effect (a beep, a click, a ping, an alarm, static, a hum) | Study stage: reproduce as it is, fidelity first, from measured partials, length, envelope, order; even a few notes. Finish stage: whether a few-note sound is arranged is the user's judgement |
| Music (a melody, a theme's rhythm, a cue from the score) | Study stage: reproduce the tune as measured, as a sound effect is; make no arrangement of your own. Finish stage: the user directs the arrangement; the original's note sequence never lands |

- An effect reproducing a scene: check every sound the original plays in it; use them where
  possible, action by action (cursor landing, gauge filling, completion), not a generic palette.
- Measure from clips: [fit](theme-sound-fit.md). A film clip under dialogue → the
  timing; a clean effects copy → the balance.
- A build that makes every sound "new, harmonized" where the source has the sound → not the
  requested work; it goes back for measurement (the user's rule, 2026-12-07).
- The package ships the sounds.
- Sound follows the wording's model ([finishing](theme-finish.md) → "Wording"; the user's
  decision, 2026-11-29): build with the original's, list what is still the original's, change it
  only as the user directs.
- Study stage: a sound effect (a tick, a beep, a sweep, a confirm) and a tune (background music, a
  melody, a jingle) alike → reproduce it as measured: analyse the source's waveform, write the
  values down as text, synthesise from those values. Arrange, alter or hold back none on your own —
  but for rule C below. The user listens.
- Choosing any effect's sound → in this order (the user's rule, 2026-12-06; it orders A-D below):
  1. the original's sound for that action as it is — synthesised from measured values as close as
  possible, never a recording embedded; 2. else a suitable sound from another scene of the original,
  as it is; 3. else an arrangement (C). Never cut or time-stretch the scene's sequence to fit →
  report what does not fit, with the option.
- A sound whose source is disqualified → refill it by step 2 or 3, never leave silent a moment the
  event's shape wants a sound for; a rebuilt sound → keep a before/after render for the user (the
  user's rule, 2026-12-06).
- Where a film sound plays (the user's rules, 2026-12-06):
  - A. A sound from the original plays on the board moment that reproduces its action in the
    original's scene.
  - B. A sound that also suits another moment may play there too; say why.
  - A sound placed by rule B or C at a moment the user named no clip for → report it as
    provisional with its source video and second ([from video](theme-video.md) → "Catalogue")
    until the user has listened and accepted it (the user's rule, 2026-12-08).
  - C. A moment that wants a sound where the original is silent there and no other scene's sound
    suits, or none can be attributed → a new
    sound in harmony with the theme's film sounds, never an unrelated film sound borrowed unchanged
    nor a generic buzz or sweep. State its tie in values: pitches from the measured set or simple
    ratios of it, the same wave classes, lengths and envelopes in the measured ranges, levels per
    "Loudness". List each as "new, harmonized, not from the film".
  - D. A sound out of harmony with the film sounds → replace or remove it.
  - Every sound, C's included, names the original sound it imitates or derives from and what was
    changed ([fidelity](theme-fidelity.md) → "Inspired by the original").
- Finish stage: the user listens, judges and directs each arrangement. With every built sound →
  list what is still on the original's values or note sequence, each with where it plays. Change a
  value only as the user directs.
- Land: a tune is arranged by the user's direction before it lands — the original's note sequence
  never lands. A sound effect may stay as measured.
- What to flag to the user as a tune: several pitches heard as a phrase; a short start-up sound or
  jingle that fits that description too. Flag a borderline sound. Whether a flagged sound is a tune,
  and how it is arranged, is the user's judgement — never decide it yourself.

## Loudness

- Take the teletype typing's peak (~0.14 of full scale) as the reference.
- NOTICE's peak is the loudest (~0.22), still not sudden; ROW's sounds ~0.11; PROGRESS's typed end
  ~0.09. With no scene reproduced, the call ~0.16.
- An effect reproducing a scene → its sounds' levels relative to one another are the scene's: band
  RMS per element on the clip, matched on the board's render, the loudest at the event's level — a
  right sound at a wrong balance reads as a different sound (the user's rule, 2026-12-06;
  `run-board-sound-skynet-ending-cues.ts`).
- Setting levels → the typing loop at the typing reference; a sound the user named with a measured
  margin over its neighbours; a by-ear raise above the measured value as one named constant, listed
  as such (the user's rule, 2026-12-07).
- A layer under another sound whose scene ratio would break PROGRESS < ROW < NOTICE, or make the
  layer the event's loudest → set it by ear with the user, as one named constant whose comment keeps
  the measured ratio as the record (the user's rule, 2026-12-07).
- A loud cue over a voice masks the voice's end: to keep a word heard whole → land the cue on the word's consonant
  tail, not its vowel (the user's rule, 2026-12-13).
- A reverb over measured sounds → none: the codec's was built and measured unnecessary (the fitted
  envelopes carry the room; RT60 within 0.1 s dry); a by-ear sound that needs one → commit 442c28521.

## How kit plays them

- `THEME_DEFS` (`run-board-theme-defs.ts`): `typing`, `typed_end` and `score: score_of(<palette>)`.
- A palette is data (`run-board-sound-palettes-*.ts`): `Sound`s and `Bed`s built from the shared
  parts (`run-board-sound-voice.ts`, `run-board-sound-shape.ts`); write no per-theme copy of them.
- Each event plays one premixed WAV from its start, on the drawn timeline (`run-board-sound-score.ts`).
- A sound at a moment of its own: `opening_cues` / `ending_cues` / `notice.cues` (`at_ms`),
  `row.beats` (by the row's letters), `row.ring_ms` (the end rings on), `notice.after_peak`.
- Placing a cue → its `at_ms` below the event's length; one at or past it is dropped silently
  (`cues_within`).
- The theme's `typed_end` plays only at the OPENING's typed end; PROGRESS ends on `progress_end`, ROW
  on `row.end`. A theme may set its own NOTICE peak (`peak_ticks`) and an opening `from_ms`.
- The typing loop clicks at the pace of the place typing (its channel's `letter_ms`; an opening at its
  own): `run-board-theme-sound.ts` → `voice_of`. A module's own paces are prepared ahead with its
  first showing (`run-board-sound-prepare*.ts`, `run-board-theme-opening-ms.ts`).
- Never cut a sound mid-wave: a typing press sounds through its release, a sound that plays to its
  end is sent no stop, a stop mid-play fades briefly (`run-board-sound-resident.ts`,
  `run-board-web-audio.ts`, `run-board-sound-keypad.ts`). A click at a sound's end → check these
  before the waveform (the user's rule, 2026-12-07).
- `notice.build`: a NOTICE's rise apart from its held bed.
- `Bed.own`: a theme-computed bed in place of `drone` / `pulse`; ENDING does not sink it.
- No theme plays the board's cues (`run-board-sound-cues.ts`); a shown theme mutes them.
- A sound's WAV is cached and its key must tell every rendering apart → `run-board-sound-wav.ts`;
  the cache, the preparing mark and the prune: `docs/josh-commands-board.md` → `josh run:board`;
  the general rule for any wait: a mark on screen while the board waits.
- A sound's bytes changed → `run-board-sound-score.golden.test.ts` fails; never re-record it for a
  speed or cache change.

## What a new theme decides

Decide with the look: typing, typed end, NOTICE's call, bed, peak, blink sound and close, ROW's start,
its sound while typing (on which beats) and its end, whether PROGRESS has a typed end, and the
OPENING's and ENDING's sounds.

## Checking

- Report per theme and event: pitch, length, peak and when it plays.
- Record one NOTICE's, ROW's and PROGRESS's play calls: one each, at the event's start.
- Handing a sound over → give the board view command only; give a per-sound play command only when
  the user asks (the user's preference, 2026-12-06); it goes in one code block copied whole,
  `cd <work tree> && pnpm josh run:board --theme <name>`, no `--serve` (2026-12-08).
- Every sound late → the output device first ([check](theme-sound-check.md) → "Playing").
- The user reports a requested sound unheard → check in order: the wiring (which event plays it), its
  time against the event's length, its margin over what plays around it (window RMS, dB); the cache is
  content-addressed and the last suspect (the user's rule, 2026-12-07).
- A picture and a sound out of step in some themes is intended (the user's decision); do not align them;
  a scene-reproducing event follows [motion](theme-motion.md) → "Changing a look or a pace".
- Asking the user to check or judge a sound or a look → the original's time link (URL with its
  second) beside each item, every time ([from video](theme-video.md) → "Catalogue"; the user's rule,
  2026-12-06).
