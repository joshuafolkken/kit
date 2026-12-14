# Sound check

Read from [fit](theme-sound-fit.md): judging a fitted cue, placing it in a slot and handing it to the
user.

## Stop on audibility

- Judging a cue done → run `pnpm josh board:ear check <cue> <slot> <source> --from <ms> --to <ms>`
  once and quote its lines; done when it finds no audible item. It cuts the clip, renders the cue,
  aligns attack and peak-window level, and classes each item by the rules below: overall level, each
  Bark band's worst 10 ms cell, pitch, onset, length and noise. Its `ear features` lines are the
  comparison "Before the user listens" reports; the long-window line count stands for the comb check.
- A line it marks `unjudged` → a capture cannot judge it (gain, a line only one side holds); read
  the figures it prints beside the ear. An ear-approved cue it marks audible → no action ("Slots and
  approval").
- A difference below −60 dB re peak, or 20 dB or more under the clip in its band → under the floor,
  ignored.
- JND → level 1 dB overall, 3 dB per Bark band; pitch 5 cents held ≥50 ms; onset 10 ms; tail
  20 ms or 10% of the length, whichever is larger; added buzz or noise 6 dB over the clip.
- A ratio-scaled fit item (level, duration, reverb depth, decay time / RT60, fluctuation 1−ρ) →
  passes within 0.8–1.25× of its target (level ±2 dB), in place of the JND above; reported as a
  ratio to its target. Only a target past [fit](theme-sound-fit.md)'s room checks counts; one found
  an artefact is replaced by a valid measure, or dropped and left to the ear, with the user's
  agreement.
- A measure dropped from the pass criteria → recorded in the code comment beside its fitted
  constant: what it measured and that the ear decides (`run-board-sound-palettes-codec.ts` →
  `OVER_REVERB_DEPTH`).
- Classing a difference:
  - audible (>2× JND, lasting ≥30 ms or repeating) → fixed in the one refit;
  - borderline (1–2× JND) → the user decides;
  - inaudible (under the floor or <1× JND) → listed, never fixed.
- The cue cleaner than the clip (less noise) → never a defect.
- Rounds → one fit, one check, at most one refit naming only the audible items, then a re-measure;
  keep the version with fewer audible items, on a tie the earlier one. Why: number-chasing loops
  never end, and a difference no one hears is left alone.
- An item still outside its range after the refit → reported to the user with what is off and what
  would close it; no further refit, never a silent split of the difference.

## Slots and approval

- Whether a cue's console version replaces SOUND 1's → the user's ear decides, per cue (2026-12-09).
- Placing a cue in a sound set (the sound demo's slot) → SOUND 1 the confirmed cues, each the exact
  version the user heard; SOUND 2 the candidates; SOUND 3 the experiments, SOUND 2's cues but where
  an experiment replaces one, ADPCM; no SOUND 4 (PCM render kept in `run-board-sound-codec-spu.ts` →
  `Coding`) (the user, 2026-12-10; `run-board-sound-codec-variant.ts`).
- A confirmed cue → its adopted sound in S1–S3 alike, one source (the user's order, 2026-12-10;
  `run-board-sound-codec-instruments.ts` → `CHIPS`; each cue's instruments in its own
  `run-board-sound-codec-cue-<cue>.ts`, their shared parts in `run-board-sound-codec-instruments-common.ts`).
- A cue the board does not play → removed, not fitted (the user's order, 2026-12-10).
- An ear-approved cue → never refit unless the user asks.
- The user says "S2 OK" / "S3 OK" → the cue is confirmed with that slot's sound. S1 changes only on
  the user's order; the confirmed cues were set into S1 on 2026-12-10.
- The slots → S2 the dry chip version; S3 S2 through the console's reverb (codec: PS1 SPU); S1 the
  approved sound, set from S2 or S3 only on the user's order.
- Changing one slot → prove every other slot unchanged by sample and peak hashes of every sound,
  before and after.

## Before the user listens

- Promoting or handing over a fitted cue → compare it with the clip by ear features (pitch and its movement, attack, timbre and harmonic shape, length and envelope, noise against clean tone) and report that beside the dB miss, quoting `board:ear check`'s `ear features` lines; a dB miss alone is not the ear (the user's rule, 2026-12-09; the select, `run-board-sound-codec-cue-select.ts`).
- A refit whose ear features match the version it replaces → say it changes nothing audible, or change what the ear hears (2026-12-09; the whine).
- Before a fitted cue goes to the user to listen → an independent check compares its render with the reference clip on the ear features above plus reverb and thickness; a failing cue goes back to fitting, never to the user; start from `pnpm josh board:ear check`'s output, measure what it leaves out (reverb, thickness) with `pnpm josh board:ear <analysis>`, and leave the renders, the decoded clip excerpt and its outputs in scratch (the user's rule, 2026-12-09).
- Fitting a set of sounds → hand each instrument or group over for listening as it is fitted, never
  held for the whole set (the user's rule, 2026-12-09).

## Report to the user (Japanese)

- Handing a cue back, to the main line or the user → run the pre-hand-back checklist and write the
  lists by the table template ([report](theme-sound-report.md)).
- A synthesised voice's data can shrink with no audible loss → propose that reduction, with the size
  before and after.

## Lessons from ear reviews

Each lesson is a check the fitter runs before a cue goes to the user, drawn from a refit the user's
ear asked for (the user, 2026-12-10). "Check:" names the `pnpm josh board:ear <analysis>` that
measures it; 7, 9, 10 and 12 are procedure and have none.

1. Choosing a cue's sample rate and top band → from the clip's measured top band; never low-pass
   under clip content standing over the floor; model the SPU's image lines. A top under the clip's
   content sounds muffled or far (10 CONFIRM: `rate/2` at 11.025 kHz cut its >12 kHz band by
   14–18.5 dB; PROGRESS's typed end 「こもって」「遠い」, 2026-12-09). A top line near `rate/2` →
   its images drawn into a sample at twice the rate ([fit](theme-sound-fit.md) → "Console chips"; 10
   CONFIRM: raised to meet the read's loss, the floor rose 8–16 dB over the rip's at 2–8 kHz). Check: `top`.
2. Cues that should differ (a short and a long version) → each mapped to its own clip segment;
   before hand-over compare their render hashes and each length against its own segment
   (CONFIRM_ON and CONFIRM played one sound). Check: `shape` → length.
3. Fitting a cue → from the exact clip and segment the user cites: list what the segment holds and
   confirm by its time link which sound is meant (16 ROW held only QB5; QB5's held pitches came
   from another clip, 10–35 cents off; the ENDING whine meant was the falling one). Check: `track`.
4. A buzzing, crackling or noisy cue → also analyse 1–2 ms frames for amplitude modulation,
   roughness, crackle and jitter, and name any trembling component before fitting; a Bark × 10 ms
   map averages it away. Measure per band the pulse period and kurtosis, and each looped line's FM
   depth in cents, not the noise level alone (14 QB5's 「ビリビリ」: a 110 Hz pulse train,
   kurtosis 17 against S2's 6.2; loop FM 18–36 cents against S2's 1–12). Check: `frames`, `track` → FM depth.
5. A band-mean distance that looks close → still track the clip's salient tonal lines (pitch,
   sweep, level over their neighbours) and check each stands out as in the clip; a sparkle is such
   lines plus voice thickness (the whine's 「輝き」「厚み」). A sweep → one continuous glide, never
   stepped short lines; check its prominence (level over its ±20% band) against the clip (15
   CLOSE_TOP's 「チュイーン」: one 3630→1769 Hz sweep and its octave below; S2's steps lost 8–12 dB).
   Highs heard less clear 「高音がはっきりクリアに」 → lines or noise per high band as the clip has
   them ([fit](theme-sound-fit.md) → "Noise"; 15 CLOSE_TOP: lines 15–25 dB clear at 3–9 kHz, S3's
   noise at their level). Highs lost 「高音（倍音？）が落ちて」 → the same (4 SELECT S3). Check: `track` →
   prominence, `top`.
6. Noise, the most frequent correction → compare the tonal-to-noise balance per stage with the clip,
   check the noise falls to the floor where the clip's does, none carried into a later tone or past
   the end ([fit](theme-sound-fit.md) → "Noise"); a noise-main cue rebuilt as lines goes thin and
   rough (OPENING, ENDING, SELECT, CALL, ROW's end, V5, V8, 2026-12-08/09). Check: `shape` → tonal
   share, tail.
7. A second slot → [report](theme-sound-report.md) → "Pre-hand-back checklist" 1, S1 included (TICK).
8. A difference between versions → attribute it only after isolating the cue: a solo render at the
   same level (a SELECT level effect was reported as a CONFIRM difference). Check: `render`, `map`.
9. A cue the user cannot place 「どの音かわからない」 → [report](theme-sound-report.md) → "Table rules".
10. Refits that keep chasing numbers 「いつまでやるの？」 → "Stop on audibility" → "Rounds".
11. The ear prefers a version the distance scores worse, twice → re-check the reference, not the
    fit: compare each upload of the sound (a clean rip, an in-game capture) by loudest line,
    centroid over 0–30 ms, attack, length and tail; in the segment, mark the music and the next
    sound, and keep only lines 6 dB over the music in their band ([fit](theme-sound-fit.md) →
    "Noise"): a part the clip's music hides plays bare on the board, and a distance with the music
    added to the render does not see it (10 CONFIRM: the rip's loudest line 10.58 kHz, the
    capture's 7.05 kHz; S2's ring-out 4–9 dB over the capture's, under its music, heard alone as a
    second, rougher tone). A clean rip uploaded → the rip is the reference, the capture only for
    what the rip lacks (10 CONFIRM: S1 preferred again with that ring-out gone). Check: `spectrum`, `shape`.
12. One cue of a family approved, then 「これに音質を合わせる」 → [fit](theme-sound-fit.md) →
    "Console chips", `rip_coded` (2026-12-10: CONFIRM_ON and SELECT S3 after 10 S3).
13. A cue heard too clean or light 「荒々しい、ざらついた重厚感」 → [fit](theme-sound-fit.md) →
    "Noise in a clip"; a floor masked by its band's lines → `alert_rough_partials` (8 ALERT S3). Check: `frames` → kurtosis.
14. 「S1だけ高い音」 → S1's lines are the reference: `select_rip_highs` (4 SELECT S3). Check: `spectrum`.
15. A glide heard broken up 「途切れ途切れ」 → a pitch track rendered as separate notes can turn a continuous glide into choppy steps: compare dips and re-triggers on the full-band 2 ms envelope, and per band in the dips, against the clip's continuity ([fit](theme-sound-fit.md) → "Measuring a clip"; 13 TRILL's rise, `run-board-sound-codec-psg.ts` → `TRILL_CHIP`). Check: `frames`, `shape`.

- After every ear review — a refit request, or an OK that took more than one round → add or sharpen
  a lesson here in the same change (the user, 2026-12-10: 「今後も更新するように」).

## Playing

- A Mac plays every sound through one resident player; frames trail by its latency
  (`run-board-sound-resident.ts`, `run-board-sound-latency.ts`).
- Every sound of every theme late against the screen → check the output device before the code: a
  Bluetooth output adds its own delay; time `afplay` on a short silent file to see it.

## Codec

The codec theme's cues are rebuilt as console-chip sounds (PS1/PS2 SPU ADPCM, MSX PSG) fitted to
YouTube clips (the user's rules, 2026-12-10); its listen command is `--theme codec`.

- Fitting or judging a codec cue → ADPCM only. The PCM render (`run-board-sound-codec-spu.ts` →
  `Coding`, `'pcm'`) stays with no slot on it, for a future Player ON/OFF; never remove it.
- Naming with the user → the ring (code ENTER/RING) is CALL; the notice cue (`notice.call`) is
  ALERT; the slots are S1/S2/S3.

## Maintenance

- The user sets a new sound rule → add it to the fit or check document in the same change, worded
  for any theme; into "Codec" only a fact true of the codec theme alone (the user, 2026-12-10:
  「毎回書いて」).
