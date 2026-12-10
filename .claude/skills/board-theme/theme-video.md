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
- The user's link carries one time and their words another → measure both stretches, use the one
  that holds the sound, and report the mismatch (the user's rule, 2026-12-07).
- `yt-dlp`: an SDR stream (HDR gives wrong colors); 480p to survey; 720p or more only for a section
  studied closely; audio separately.
- Keep videos, frames and clips under `.josh/tmp/scratch/<work>-video/`, never in the repository.
  Delete them when the work is done.
- A video kept past two weeks or 512 MB → keep it outside `scratch/` (`scripts/josh/temporary-prune.ts`).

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
- Measuring an action's sound → full-band, never the strongest partial alone: every component
  carrying loudness, partial families, envelopes, the sounds before and after; cross-check a second
  upload (a PAL copy runs ~4% fast) (the user's rule, 2026-12-06).
- Proving closeness → in time, never by a whole-clip band average: onset list, frequency tracks,
  per-100 ms band envelopes, the same analysis on the clip beside the render (the user's rule,
  2026-12-06; 2026-12-07).
- A sound has a pitched part and a noise part → measure them apart: sinusoidal tracks (fundamental,
  harmonics, glides, beeps) frame by frame, then the residual noise (band, envelope, onset offset).
- Building it → the pitched part first, checked alone against the clip's tracks; add the noise at the
  measured pitched-to-noise level ratio per stage, never above it. A noise part lost makes it another
  sound; a render whose tonal share is well under the clip's is not done (the user's rule,
  2026-12-06; 2026-12-07).
- The ear hears a tone over its noise far more than raw power says → follow glides when splitting,
  weigh by loudness, keep the noise a low texture; never add noise to meet a band average (the
  user's rule, 2026-12-07).
- A background sound of the scene (a buzz, a sizzle, a crackle, a hum) is a designed effect, not
  noise → measure it as one: its periodic and pitched content first (a mains or arc rate, tones,
  glides), its phrase (the length before it repeats, its events), its swings of level and colour
  along the phrase; the noise residual only at the measured ratio (the user's rule, 2026-12-07).
- Such a sound → never a steady noise bed plus evenly spaced grains: it reads as noise repeated on a
  short cycle. Keep the source's bursts, gaps, slow swells and long cycle (the user's rule,
  2026-12-07).
- A gated or fluttering tone → measure by band RMS, not by its peak bin (the user's rule, 2026-12-06).
- The user reports a sound by ear as missing or as noise → drop the earlier analysis labels and
  measure the stretch again from a wider window; an event classified as speech or noise may be the
  effect; cross-check a clean (dialogue-free) copy and take its balance (the user's rule, 2026-12-07).
- The user hears repeated grains or clicks in a tail the source does not have → suspect broadband
  leakage of low thumps or bursts: compare the onset rise per octave at each event on the clip and
  the render; hold each event to the bands where the clip rises (the user's rule, 2026-12-07).
- A scene's sequence longer than the board's event → lengthen the event's own times; never keep only
  the sequence's tail without saying so (the user's rule, 2026-12-07).
- Noise in a clip → split it by where it lives (the user's rule, 2026-12-09):
  - at the same level in the gaps where the game is silent → capture noise (recording, capture,
    codec): measure that floor first and subtract it, never model it;
  - locked to the event (starts and stops with the sound, its own envelope) → the original's own (a
    designed static, the console's ADPCM grain): keep it as the sound's noise part, its envelopes
    reaching 0 where the clip's do; its level is the clip's median floor less a lines-only render's
    floor: tone energy is not noise.
  - music or ambience under the event → read the capture floor in the gap beside each event; keep a
    band only where it stands 6 dB over it (2026-12-09; `run-board-sound-codec-source-opening.ts`).
- A tonal sound → a source model: one pitch track per voice (a glide tracked), harmonics as level
  ratios, one shared envelope per voice, a console's mirror partials generated by rule, never stored
  (the user's rule, 2026-12-09; `run-board-sound-codec-source.ts`).
- A PS1 or PS2 cue → SPU first: play it on the SPU model; where it is worse, improve the SPU version, never keep the measured one as its fallback (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts` → `spu_render`).
- A noise-main sound (static, an explosion) → the console chip's noise (a one-shot noise sample, the noise generator), never a source model of lines (the user's rule, 2026-12-09; `run-board-sound-codec-instruments.ts` → `HISS_CHIP`).
- A theme imitating a console → play its sounds as that console does: an instrument (a sample from a
  measured harmonic recipe at its native rate) keyed on as a note (speed, ADSR, length)
  (the user's rule, 2026-12-09; `run-board-sound-codec-console.ts`).
- A console or cartridge with a sound chip (MSX PSG/SCC/FM, PS1 SPU, Famicom APU, VRC6/7, N163, FDS,
  MMC5) → identify it from the measurement and play the sound as that chip does, the data the chip's
  values (the user's rule, 2026-12-09).
- An instrument → measure it once, from its cleanest clip (the user's rule, 2026-12-09).
- A console's event-locked noise (ADPCM grain) → the instrument's own; capture hiss never
  (the user's rule, 2026-12-09; `run-board-sound-codec-console.ts`).
- Whether a cue's console version replaces SOUND 1's → the user's ear decides, per cue (the user's
  rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- Placing a cue in a sound set (the sound demo's slot) → SOUND 1 the decided cues, each the exact version the user
  heard; SOUND 2 the candidates; SOUND 3 the experiment slot, SOUND 2's cues but where an experiment
  replaces one, ADPCM (the user, 2026-12-10); no SOUND 4 (the PCM slot dropped, its render kept in
  `run-board-sound-codec-spu.ts` → `Coding`; the user, 2026-12-10); a cue moves to SOUND 1 only on the user's OK (the user's rule, 2026-12-09; `run-board-sound-codec-variant.ts`).
- A cue the board does not play by default (DROP, only under the sign-off ending) → not fitted unless
  the user asks (the user's rule, 2026-12-09; `run-board-sound-codec-items.ts` → `DROP`).
- A cause of a render differing from its clip found, or a measure decided → write its prevention rule
  into this section at once (the user's rule, 2026-12-09).
- Fitting an envelope → measure its error on linear amplitude, as the renderer interpolates, never in
  dB (the user's rule, 2026-12-09).
- A clip's noise band with a steep edge → a steep edge (`order`), never a first-order skirt; a noise
  band under a gliding tone → its edges follow the pitch (`glide`) (the user's rule, 2026-12-09).
- An original with a strong room (film, live sound) → fit the dry source and a reverb together
  (render dry × reverb against the clip), never the room as the sound's own envelopes; the reverb
  parts can be restored from commit 442c28521 (the user's rule, 2026-12-09).
- Promoting or handing over a fitted cue → compare it with the clip by ear features (pitch and its movement, attack, timbre and harmonic shape, length and envelope, noise against clean tone) and report that beside the dB miss; a dB miss alone is not the ear (the user's rule, 2026-12-09; the select, `run-board-sound-codec-instruments.ts`).
- Adding a noise or grain layer → never noisier than the clip; a grain over bands where the clip has lines reads as hiss (the user's rule, 2026-12-09; the whine, `run-board-sound-codec-instruments.ts`).
- A short transient over a longer body (a ping over a hiss) → each part its own note in time, never one recipe energy-weighted over the clip (2026-12-09; the select, `run-board-sound-codec-instruments.ts`).
- Measuring a cue → from a clip where it plays alone, never a stretch under music (2026-12-09; the select, `run-board-sound-codec-dial.ts`).
- Tracking a tone's pitch → at a few-ms step, never a smoothed glide alone, which hides a warble or trill (2026-12-09; the whine, `run-board-sound-codec-instruments.ts`).
- A refit whose ear features match the version it replaces → say it changes nothing audible, or change what the ear hears (2026-12-09; the whine).
- Before a fitted cue goes to the user to listen → an independent check compares its render with the reference clip on ear features (pitch and its movement, attack, timbre and harmonic shape, length and envelope, noise against clean tone, reverb and thickness); a failing cue goes back to fitting, never to the user; leave the renders, the decoded clip excerpt and the comparison script in scratch (the user's rule, 2026-12-09).
- A voice reported thin, or reverb or echo asked about → measure the tail after the cue's end, whether a copy keeps its delay (echo) or its pitch ratio (a detuned voice) as the glide's slope changes, and the held lines at high resolution (unison, a looped sample's comb) (2026-12-09; the whine, `run-board-sound-codec-instruments.ts`).
- Simultaneous detuned voices → a single-peak tracker reads them as one voice stepping; look for side-by-side peaks in short frames (2026-12-09; the whine).
- Matching a noise part's level to a reference → below each cue's own peak, in the stretch where it is heard, never raw power over the whole cue (2026-12-09; the select, `run-board-sound-codec-instruments.ts`).
- A sound chip's model → its console's analogue output stage too (AC coupling, low-pass), fitted by the clip's per-kHz band shape; a raw chip at 48 kHz is brighter than the console (2026-12-09; the TICK's noise, `run-board-sound-codec-psg.ts`).
- A clip cut flat at 16 kHz (−40 dB within 1 kHz) → the upload's codec: compare only below the cut, never model the cut (2026-12-09; E-9T5MpXftg).
- A tone with a loud short peak → track it over the whole cue, its quiet stretches too, with each stretch's harmonics; a noise part never stands alone where the clip has the tone under it (2026-12-09; the select, `run-board-sound-codec-instruments.ts` → `SELECT_TONE`).
- Measuring an attack → from a note's onset against that note's own peak, never against the whole cue's peak (2026-12-09; the TRILL, scratch `ear.ts`).
- A line the pitch tracker does not show in the clip → look for it in the clip's short frames before removing it: the tracker keeps the strongest line per frame only (2026-12-09; the TICK's strike, `run-board-sound-codec-psg.ts`).
- Measured levels on a chip's volume steps → the channel's full scale a high quantile of its levels, never one loud knot: notes held on a step boundary flip a whole step with the measurement's ripple (2026-12-09; the TRILL, `run-board-sound-codec-psg.ts`).
- A band missing against the clip where the clip's lines already match → it is the clip's noise there; raising a harmonic past the clip's line is not the fix (2026-12-09; the select, `run-board-sound-codec-instruments.ts`).
- A looped sample's length → its band's autocorrelation, a gliding voice's in the sample's own time (2026-12-09; the whine's fall, `run-board-sound-codec-instruments.ts` → `OVER_FALL_LOOP`).
- A "field of lines" a few Hz apart near an upload's codec cut → check it by autocorrelation before modelling it; a percentile floor drops near the cut (2026-12-09; the whine).
- A sample played on the SPU (loop join, line phases, the Gaussian read's loss) → `run-board-sound-codec-spu.ts` → `ChipNote`, `looped_pcm` (2026-12-09; the whine).
- A grain whose bands fall faster than the codec noise's edges → `run-board-sound-codec-console.ts` → `Grain` (`order`) (2026-12-09; the select).
- Comparing a short burst (a ping) → its shape from one anchor on the clip, scratch `ear.ts` → "shape from the clip's 10% ms" (2026-12-09; the select).
- Lines standing out in one frame of a noise band → track them over time before modelling a second source, scratch `band-lines.ts` (2026-12-09; the select's 6285/6680 Hz, noise peaks).
- A flat non-periodic band over a PS1 cue's lines → the SPU noise generator, `run-board-sound-codec-spu.ts` → `NoiseClock` (2026-12-09; the whine's sparkle).
- A PS1 sample's low band over the clip → its coding error's shape, `run-board-sound-codec-spu.ts` → `ERROR_FEEDBACK` (2026-12-09; the whine).
- Counting a voice's thickness → lines within a level of the strongest, scratch `thick.ts`; ear.ts's count moves with the noise floor (2026-12-09; the whine).
- An alignment near its search limit → check it against the nominal start, scratch `ear.ts` → `EAR_AT` (2026-12-09; the whine).
- Fitting a PS1 cue to a YouTube gameplay clip → its tonal part only; the clip's capture/background/codec noise is not the chip's, noise only where the sound is noise (static, gunshot); unsure → a clean SFX rip, e.g. yuPnTSSbXBw (the user's rule, 2026-12-09).
- A PS1 noise sound → a one-shot 22.05 kHz ADPCM noise sample, `run-board-sound-codec-spu.ts` → `grain_sampled` (2026-12-09; the hiss).
- A decided envelope keying on slower than the clip → `run-board-sound-codec-instruments.ts` → `edge_knots`, its falls ending before the next key-on, `sharpened` keeping the final release (2026-12-09; the ring).
- Fitting a cue → only on the clip its data comment cites, never one with music under the sound; the fitted data's comment cites its clip (2026-12-09; the alert, `run-board-sound-codec-instruments.ts` → `ALERT_CHIP`).
- Write the values as the theme's computed sounds ([sound](theme-sound.md)).
- Handing a measured sound over → give the clip's time link on the video; a play command only when
  the user asks (the user's preference, 2026-12-06). You cannot hear: the user listens and corrects.
- A table or report listing theme sounds, a producer's or investigator's too → per sound, the board
  action and moment it plays ("PROGRESS — typed end as its call ends") and the reference clip's full
  YouTube URL with `&t=<s>s` plus its time range (the user's rule, 2026-12-09).
- Listing sounds in a list or table → beside each name, the board action (its key) and the playback time in seconds from that action, the SOUND 2/3 change, the ear-feature comparison with the clip and the state (pending / OK) (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- A listen command → name the worktree path holding the change; an older worktree plays an older set (the user's rule, 2026-12-09).
- A listen-check report → number each changed sound; a changed sound stays on every later list until
  the user confirms it (確認済み) (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- Fitting a set of sounds → hand each instrument or group over for listening as it is fitted, never
  held for the whole set (the user's rule, 2026-12-09; the listen-check report above).
- A Mac plays every sound through one resident player; frames trail by its latency
  (`run-board-sound-resident.ts`, `run-board-sound-latency.ts`).
- Every sound of every theme late against the screen → check the output device before the code: a
  Bluetooth output adds its own delay; time `afplay` on a short silent file to see it.

## Codec sound fitting (console-chip rebuild)

The codec theme's cues rebuilt as console-chip sounds (PS1/PS2 SPU ADPCM, MSX PSG) fitted to
YouTube clips; the "Sound" rules above apply too (the user's rules, 2026-12-10).

### Scope and slots

- Fitting or judging a codec cue → ADPCM only. The PCM render (`run-board-sound-codec-spu.ts` →
  `Coding`, `'pcm'`) stays with no slot on it, for a future Player ON/OFF; never remove it.
- Slots → S1–S3 (`run-board-sound-codec-variant.ts` → `VARIANT_STOPS`), what each holds per
  "Placing a cue in a sound set" above.
- An ear-approved cue → never refit unless the user asks.
- The user says "S2 OK" / "S3 OK" → the cue is approved in that slot, never moved into S1; S1
  changes only on the user's explicit instruction.
- Changing one slot → prove every other slot unchanged by sample and peak hashes of every sound,
  before and after.
- Naming with the user → the ring (code ENTER/RING) is CALL; the notice cue (`notice.call`) is
  ALERT; the slots are S1/S2/S3.

### Stop on audibility

- Judging a cue done → the check finds no audible residual on a Bark-band × 10 ms level map of cue
  against clip, plus one long-window spectrum over the held parts (combs).
- A difference below −60 dB re peak, or 20 dB or more under the clip in its band → under the floor,
  ignored.
- JND → level 1 dB overall, 3 dB per Bark band; pitch 5 cents held ≥50 ms; onset 10 ms; tail
  20 ms or 10% of the length, whichever is larger; added buzz or noise 6 dB over the clip.
- Classing a difference:
  - audible (>2× JND, lasting ≥30 ms or repeating) → fixed in the one refit;
  - borderline (1–2× JND) → the user decides;
  - inaudible (under the floor or <1× JND) → listed, never fixed.
- The cue cleaner than the clip (less noise) → never a defect.
- Rounds → one fit, one check, at most one refit naming only the audible items, then a re-measure;
  keep the version with fewer audible items, on a tie the earlier one. Why: number-chasing loops
  never end, and a difference no one hears is left alone.

### Report to the user (Japanese)

- Reporting cues → three tables in this order: 1. 未確認リスト (built, awaiting the ear; なし when
  empty), 2. 作成中リスト, 3. 確認済みリスト. Numbering and keeping a changed cue listed: "A
  listen-check report" above.
- Table shape → columns `No. | 名前 | <one per slot>`; never `<br>`: each cue takes 4 rows, No. on
  the first only.
- 名前 rows → the bold name; the trigger key and play time; the source type (PS1 SPU, MSX PSG, …);
  the clip URL with its segment. All four always filled, never `—`: find them in the palette code
  and the clip first; still unknown → わからない.
- Slot rows → progress; the change; every noticed difference, numbered `<No.>-<n>`, whatever its
  class; 人に分かるか (分かる / 分かるかもしれない / ほぼ分からない / わからない).
- The listen command → alone in a fenced `sh` block, copy-paste ready, in the worktree holding the
  change ("A listen command" above): `cd <worktree> && pnpm josh run:board --theme codec`; key
  hints on a separate line.

### Maintenance

- The user sets a new codec sound rule → add it to this section in the same change (the user,
  2026-12-10: 「毎回書いて」).

## Tooling

- `pnpm josh scratch:run` blocks child processes → run `yt-dlp` and `ffmpeg` from the shell.
- The scope hook refuses a shell function body, and a command substitution naming a file → a plain
  `for` loop and explicit names.
- Without `drawtext`, a contact-sheet tile's time is its index × the interval.
