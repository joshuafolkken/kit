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
- Before a fitted cue goes to the user to listen → an independent check compares its render with the reference clip on ear features (pitch and its movement, attack, timbre and harmonic shape, length and envelope, noise against clean tone, reverb and thickness); a failing cue goes back to fitting, never to the user; leave the renders, the decoded clip excerpt and the comparison script in scratch (the user's rule, 2026-12-09).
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
  change ("A listen command" above): `cd <worktree> && pnpm josh run:board --theme <theme>`; key
  hints on a separate line.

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
