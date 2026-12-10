# Sound check

Read from [fit](theme-sound-fit.md): judging a fitted cue, placing it in a slot and handing it to the
user.

## Stop on audibility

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

## Slots and approval

- Whether a cue's console version replaces SOUND 1's → the user's ear decides, per cue (the user's
  rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- Placing a cue in a sound set (the sound demo's slot) → SOUND 1 the decided cues, each the exact version the user
  heard; SOUND 2 the candidates; SOUND 3 the experiment slot, SOUND 2's cues but where an experiment
  replaces one, ADPCM (the user, 2026-12-10); no SOUND 4 (the PCM slot dropped, its render kept in
  `run-board-sound-codec-spu.ts` → `Coding`; the user, 2026-12-10); a cue moves to SOUND 1 only on the user's OK (the user's rule, 2026-12-09; `run-board-sound-codec-variant.ts`).
- A cue the board does not play by default (DROP, only under the sign-off ending) → not fitted unless
  the user asks (the user's rule, 2026-12-09; `run-board-sound-codec-items.ts` → `DROP`).
- Slots → S1–S3 (`run-board-sound-codec-variant.ts` → `VARIANT_STOPS`), what each holds per
  "Placing a cue in a sound set" above.
- An ear-approved cue → never refit unless the user asks.
- The user says "S2 OK" / "S3 OK" → the cue is approved in that slot, never moved into S1; S1
  changes only on the user's explicit instruction.
- Changing one slot → prove every other slot unchanged by sample and peak hashes of every sound,
  before and after.

## Before the user listens

- Promoting or handing over a fitted cue → compare it with the clip by ear features (pitch and its movement, attack, timbre and harmonic shape, length and envelope, noise against clean tone) and report that beside the dB miss; a dB miss alone is not the ear (the user's rule, 2026-12-09; the select, `run-board-sound-codec-instruments.ts`).
- A refit whose ear features match the version it replaces → say it changes nothing audible, or change what the ear hears (2026-12-09; the whine).
- Before a fitted cue goes to the user to listen → an independent check compares its render with the reference clip on the ear features above plus reverb and thickness; a failing cue goes back to fitting, never to the user; leave the renders, the decoded clip excerpt and the comparison script in scratch (the user's rule, 2026-12-09).
- Fitting a set of sounds → hand each instrument or group over for listening as it is fitted, never
  held for the whole set (the user's rule, 2026-12-09; the listen-check report below).

## Report to the user (Japanese)

- Handing a measured sound over → give the clip's time link on the video; a play command only when
  the user asks (the user's preference, 2026-12-06). You cannot hear: the user listens and corrects.
- A table or report listing theme sounds, a producer's or investigator's too → per sound, the board
  action and moment it plays ("PROGRESS — typed end as its call ends") and the reference clip's full
  YouTube URL with `&t=<s>s` plus its time range (the user's rule, 2026-12-09).
- Listing sounds in a list or table → beside each name, the board action (its key) and the playback time in seconds from that action, the SOUND 2/3 change, the ear-feature comparison with the clip and the state (pending / OK) (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- A listen command → name the worktree path holding the change; an older worktree plays an older set (the user's rule, 2026-12-09).
- A listen-check report → number each changed sound; a changed sound stays on every later list until
  the user confirms it (確認済み) (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts`).
- Reporting cues → three tables in this order: 1. 未確認リスト (built, awaiting the ear, nothing
  else; なし when empty), 2. 作成中・作成予定リスト (in work or planned, a cue with no S2/S3 yet too),
  3. 確認済みリスト. Numbering and keeping a changed cue listed: "A listen-check report" above.
- Table shape → columns `No. | 名前 | <one per slot>`; never `<br>`: each cue takes 4 rows, No. on
  the first only.
- 名前 rows → the bold name; the trigger key and play time; the source type (PS1 SPU, MSX PSG, …);
  the clip URL with its segment. All four always filled, never `—`: find them in the palette code
  and the clip first; still unknown → わからない.
- Slot rows → progress; the change in words the ear hears against S1 or the version before, no code
  name; each difference from the clip as `<No.>-<n>`; 人に分かるか (分かる / 分かるかもしれない /
  ほぼ分からない / わからない); all filled for an approved cue too (the user, 2026-12-10).
- The listen command → alone in a fenced `sh` block, copy-paste ready, in the worktree holding the
  change ("A listen command" above): `cd <worktree> && pnpm josh run:board --theme <theme>`; key
  hints on a separate line.

## Lessons from ear reviews

Each lesson is a check the fitter runs before a cue goes to the user, drawn from a refit the user's
ear asked for (the user, 2026-12-10).

1. Choosing a cue's sample rate and top band → from the clip's measured top band; never low-pass
   under clip content standing over the floor; model the SPU's image lines. A top under the clip's
   content sounds muffled or far (10 CONFIRM: `rate/2` at 11.025 kHz cut its >12 kHz band by
   14–18.5 dB; PROGRESS's typed end 「こもって」「遠い」, 2026-12-09). A top line near `rate/2` →
   its images drawn into a sample at twice the rate ([fit](theme-sound-fit.md) → "Console chips"; 10
   CONFIRM: raised to meet the read's loss, the floor rose 8–16 dB over the rip's at 2–8 kHz).
2. Cues that should differ (a short and a long version) → each mapped to its own clip segment;
   before hand-over compare their render hashes and each length against its own segment
   (CONFIRM_ON and CONFIRM played one sound).
3. Fitting a cue → from the exact clip and segment the user cites: list what the segment holds and
   confirm by its time link which sound is meant (16 ROW held only QB5; QB5's held pitches came
   from another clip, 10–35 cents off; the ENDING whine meant was the falling one).
4. A buzzing, crackling or noisy cue → also analyse 1–2 ms frames for amplitude modulation,
   roughness, crackle and jitter, and name any trembling component before fitting; a Bark × 10 ms
   map averages it away. Measure per band the pulse period and kurtosis, and each looped line's FM
   depth in cents, not the noise level alone (14 QB5's 「ビリビリ」: a 9.071 ms (110.24 Hz) pulse
   train, kurtosis 17 in 4.4–6.4 kHz against S2's 6.2; loop FM 18–36 cents against S2's 1–12).
5. A band-mean distance that looks close → still track the clip's salient tonal lines (pitch,
   sweep, level over their neighbours) and check each stands out as in the clip; a sparkle is such
   lines plus voice thickness (the whine's 「輝き」「厚み」). A sweep → one continuous glide, never
   stepped short lines; check its prominence (level over its ±20% band) against the clip (15
   CLOSE_TOP's 「チュイーン」: one 3630→1769 Hz sweep and its octave below; S2's steps lost 8–12 dB).
   Highs heard less clear 「高音がはっきりクリアに」 → lines or noise per high band as the clip has
   them ([fit](theme-sound-fit.md) → "Noise"; 15 CLOSE_TOP: lines 15–25 dB clear at 3–9 kHz, S3's
   noise at their level). Highs lost after a recode 「高音（倍音？）が落ちて」 → lesson 5's line track
   (4 SELECT S3: the clip's 5.7–6.7 kHz lines played as noise).
6. Noise, the most frequent correction → compare the tonal-to-noise balance per stage with the clip,
   check the noise falls to the floor where the clip's does, none carried into a later tone or past
   the end ([fit](theme-sound-fit.md) → "Noise"); a noise-main cue rebuilt as lines goes thin and
   rough (OPENING, ENDING, SELECT, CALL, ROW's end, V5, V8, 2026-12-08/09).
7. A second slot → only where it differs from the first audibly (>2× JND); otherwise hand over one
   candidate (TICK: S2 and S3 differed by a 10 ms onset thump the user could not hear).
8. A difference between versions → attribute it only after isolating the cue: a solo render at the
   same level (a SELECT level effect was reported as a CONFIRM difference).
9. A cue the user cannot place 「どの音かわからない」 → fill the report's name rows before sending
   ("Report to the user"; three times, 2026-12-09).
10. Refits that keep chasing numbers 「いつまでやるの？」 → "Stop on audibility" → "Rounds".
11. The ear prefers a version the distance scores worse, twice → re-check the reference, not the
    fit: compare each upload of the sound (a clean rip, an in-game capture) by loudest line,
    centroid over 0–30 ms, attack, length and tail; in the segment, mark the music and the next
    sound, and keep only lines 6 dB over the music in their band ([fit](theme-sound-fit.md) →
    "Noise"): a part the clip's music hides plays bare on the board, and a distance with the music
    added to the render does not see it (10 CONFIRM: the rip's loudest line 10.58 kHz, the
    capture's 7.05 kHz; S2's ring-out 4–9 dB over the capture's, under its music, heard alone as a
    second, rougher tone). A clean rip uploaded → the rip is the reference, the capture only for
    what the rip lacks (10 CONFIRM: S1 preferred again with that ring-out gone).
12. One cue of a family approved, then 「これに音質を合わせる」 → [fit](theme-sound-fit.md) →
    "Console chips", `rip_coded` (2026-12-10: CONFIRM_ON and SELECT S3 after 10 S3).
13. A cue heard too clean or light 「荒々しい、ざらついた重厚感」 → [fit](theme-sound-fit.md) →
    "Noise" → "Noise in a clip", the event-locked floor between lines per band from 50 Hz (8
    ALERT S3).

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
