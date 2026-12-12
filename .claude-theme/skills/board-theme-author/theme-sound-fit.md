# Sound fitting

Read from [from video](theme-video.md) → "Sound": measuring a clip and building its sound. Checking
a fitted cue and handing it to the user: [check](theme-sound-check.md).

- A cause of a render differing from its clip found, or a measure decided → write its prevention rule
  into this document at once (the user's rule, 2026-12-09).

## Measuring a clip

- Measuring an action's sound → full-band, never the strongest partial alone: every component
  carrying loudness, partial families, envelopes, the sounds before and after; cross-check a second
  upload (a PAL copy runs ~4% fast) (the user's rule, 2026-12-06).
- Proving closeness → in time, never by a whole-clip band average: onset list, frequency tracks,
  per-100 ms band envelopes, the same analysis on the clip beside the render (the user's rule,
  2026-12-06; 2026-12-07).
- A sound has a pitched part and a noise part → measure them apart: sinusoidal tracks (fundamental,
  harmonics, glides, beeps) frame by frame, then the residual noise (band, envelope, onset offset).
- A gated or fluttering tone → measure by band RMS, not by its peak bin (the user's rule, 2026-12-06).
- The user reports a sound by ear as missing or as noise → drop the earlier analysis labels and
  measure the stretch again from a wider window; an event classified as speech or noise may be the
  effect; cross-check a clean (dialogue-free) copy and take its balance (the user's rule, 2026-12-07).
- An instrument → measure it once, from its cleanest clip (the user's rule, 2026-12-09).
- Measuring a cue → from a clip where it plays alone, never a stretch under music (2026-12-09; the select, `run-board-sound-codec-dial.ts`).
- Fitting a cue → only on the clip its data comment cites, never one with music under the sound; the fitted data's comment cites its clip (2026-12-09; the alert, `run-board-sound-codec-cue-alert.ts` → `ALERT_GRIT_CHIP`).
- Tracking a tone's pitch → at a few-ms step, never a smoothed glide alone, which hides a warble or trill (2026-12-09; the whine, `run-board-sound-codec-cue-whine.ts`).
- A voice reported thin, or reverb or echo asked about → measure the tail after the cue's end, whether a copy keeps its delay (echo) or its pitch ratio (a detuned voice) as the glide's slope changes, and the held lines at high resolution (unison, a looped sample's comb); a tail or copy is room only past the strong-room rule's checks (2026-12-09; the whine, `run-board-sound-codec-cue-whine.ts`).
- Simultaneous detuned voices → a single-peak tracker reads them as one voice stepping; look for side-by-side peaks in short frames (2026-12-09; the whine).
- A tone with a loud short peak → track it over the whole cue, its quiet stretches too, with each stretch's harmonics; a noise part never stands alone where the clip has the tone under it (2026-12-09; the select, `run-board-sound-codec-cue-select.ts`).
- A tracked line's level at 0 or pitch an octave off for a frame or two inside a held tone → check the clip's band envelope there before keeping the knot: a tracker gap, not the sound (2026-12-10; the TRILL's rise, `run-board-sound-codec-psg.ts` → `TRILL_CHIP`).
- Measuring an attack → from a note's onset against that note's own peak, never against the whole cue's peak, `pnpm josh board:ear shape <wav>` → "attack" (2026-12-09; the TRILL).
- A line the pitch tracker does not show in the clip → look for it in the clip's short frames before removing it: the tracker keeps the strongest line per frame only (2026-12-09; the TICK's strike, `run-board-sound-codec-psg.ts`).
- A clip cut flat at 16 kHz (−40 dB within 1 kHz) → the upload's codec: compare only below the cut, never model the cut (2026-12-09; E-9T5MpXftg).
- A "field of lines" a few Hz apart near an upload's codec cut → check it by autocorrelation before modelling it; a percentile floor drops near the cut (2026-12-09; the whine).
- Comparing a short burst (a ping) → its shape from one anchor on the clip: `board:ear shape` on clip and render, each cut from its own 10 % onset with `--from` (2026-12-09; the select).
- Lines standing out in one frame of a noise band → track them over time before modelling a second source, `board:ear track --from --to` on that stretch (2026-12-09; the select's 6285/6680 Hz, noise peaks).
- Counting a voice's thickness → lines within a level of the strongest, `board:ear spectrum --range <dB>`; a count over the noise floor moves with the floor (2026-12-09; the whine).
- An alignment near its search limit → check it against the nominal start: `board:ear clip` at the nominal start, then `board:ear map` (2026-12-09; the whine).
- An ear measurement → `pnpm josh board:ear <analysis>` (`docs/josh-commands-board.md`), never a scratch script; a yardstick it lacks is added to it (2026-12-13).
- A looped sample's length → its band's autocorrelation, a gliding voice's in the sample's own time (2026-12-09; the whine's fall, `run-board-sound-codec-cue-over-whine-dry.ts` → `OVER_FALL_LOOP`).

## Noise

- A background sound of the scene (a buzz, a sizzle, a crackle, a hum) is a designed effect, not
  noise → measure it as one: its periodic and pitched content first (a mains or arc rate, tones,
  glides), its phrase (the length before it repeats, its events), its swings of level and colour
  along the phrase; the noise residual only at the measured ratio (the user's rule, 2026-12-07).
- Such a sound → never a steady noise bed plus evenly spaced grains: it reads as noise repeated on a
  short cycle. Keep the source's bursts, gaps, slow swells and long cycle (the user's rule,
  2026-12-07).
- The user hears repeated grains or clicks in a tail the source does not have → suspect broadband
  leakage of low thumps or bursts: compare the onset rise per octave at each event on the clip and
  the render; hold each event to the bands where the clip rises (the user's rule, 2026-12-07).
- Noise in a clip → split it by where it lives (the user's rule, 2026-12-09):
  - at the same level in the gaps where the game is silent → capture noise (recording, capture,
    codec): measure that floor first and subtract it, never model it;
  - locked to the event (starts and stops with the sound, its own envelope) → the original's own (a
    designed static, the console's ADPCM grain): keep it as the sound's noise part, its envelopes
    reaching 0 where the clip's do; its level is the clip's median floor less a lines-only render's
    floor: tone energy is not noise.
  - music or ambience under the event → read the capture floor in the gap beside each event; keep a
    band only where it stands 6 dB over it (2026-12-09; the opening's whine and ring, `run-board-sound-codec-cue-whine.ts`, `run-board-sound-codec-cue-call.ts`).
- Adding a noise or grain layer → never noisier than the clip; a grain over bands where the clip has lines reads as hiss (the user's rule, 2026-12-09; the whine, `run-board-sound-codec-cue-whine.ts`).
- Matching a noise part's level to a reference → below each cue's own peak, in the stretch where it is heard, never raw power over the whole cue (2026-12-09; the select, `run-board-sound-codec-cue-select.ts`).
- A noise layer fitted as the clip less the measured lines → first every line a tone's series holds in its bands, half multiples too, each over its ±8% band; else the layer carries their energy as hiss (2026-12-10; the whine, `run-board-sound-codec-cue-close-top.ts` → `CLOSE_CLEAR_CHIP`).
- A band missing against the clip where the clip's lines already match → it is the clip's noise there; raising a harmonic past the clip's line is not the fix (2026-12-09; the select, `run-board-sound-codec-cue-select.ts`).
- A clip's noise band with a steep edge → a steep edge (`order`), never a first-order skirt; a noise
  band under a gliding tone → its edges follow the pitch (`glide`) (the user's rule, 2026-12-09).
- A grain whose bands fall faster than the codec noise's edges → `run-board-sound-codec-console.ts` → `Grain` (`order`) (2026-12-09; the select).
- Fitting a PS1 cue to a YouTube gameplay clip → its tonal part only; the clip's capture/background/codec noise is not the chip's, noise only where the sound is noise (static, gunshot); unsure → a clean SFX rip, e.g. yuPnTSSbXBw (the user's rule, 2026-12-09).

## Building

- Building it → the pitched part first, checked alone against the clip's tracks; add the noise at the
  measured pitched-to-noise level ratio per stage, never above it. A noise part lost makes it another
  sound; a render whose tonal share is well under the clip's is not done (the user's rule,
  2026-12-06; 2026-12-07).
- The ear hears a tone over its noise far more than raw power says → follow glides when splitting,
  weigh by loudness, keep the noise a low texture; never add noise to meet a band average (the
  user's rule, 2026-12-07).
- A scene's sequence longer than the board's event → lengthen the event's own times; never keep only
  the sequence's tail without saying so (the user's rule, 2026-12-07).
- A tonal sound → a source model: one pitch track per voice (a glide tracked), harmonics as level
  ratios, one shared envelope per voice, a console's mirror partials generated by rule, never stored
  (the user's rule, 2026-12-09; `run-board-sound-codec-source.ts`).
- Fitting an envelope → measure its error on linear amplitude, as the renderer interpolates, never in
  dB (the user's rule, 2026-12-09).
- An original with a strong room (film, live sound) → fit the dry source and a reverb together
  (render dry × reverb against the clip), never the room as the sound's own envelopes; the reverb
  parts can be restored from commit 442c28521 (the user's rule, 2026-12-09). Before calling any
  feature room or reverb, check: (a) L/R differ (an SPU reverb is stereo; a bit-identical L/R rip
  carries none); (b) it starts after a pre-delay (SPU presets 40–43 ms), not with the onset; (c) it
  survives a dropout in the original (a room leaves a tail, a source feature drops with the signal).
  Fit as reverb only a feature passing all three; a fluctuation from the onset goes in the dry source
  (2026-12-12; OVER_WHINE's rip, the in-game video's side/mid targets).
- A short transient over a longer body (a ping over a hiss) → each part its own note in time, never one recipe energy-weighted over the clip (2026-12-09; the select, `run-board-sound-codec-cue-select.ts`).
- A decided envelope keying on slower than the clip → `run-board-sound-codec-cue-call.ts` → `edge_knots`, its falls ending before the next key-on, `sharpened` keeping the final release (2026-12-09; the ring).
- Write the values as the theme's computed sounds ([sound](theme-sound.md)).

## Console chips

- Console-chip accuracy → `CLAUDE.md` → "Aim for 120, not 80" → "reproduce-first": periods, clamps, ADSR register words and the Gaussian table exact; only CPU emulation and clock-exact timing stop at about 95% (the user's rule, 2026-12-12).
- An instrument → generated at load from its parameters (the measured recipe), never a stored recording or sound bank; a file a player imports (MOD, VAB) brings its own samples (the user's rule, 2026-12-12).
- A PS1 or PS2 cue → SPU first: play it on the SPU model; where it is worse, improve the SPU version, never keep the measured one as its fallback (the user's rule, 2026-12-09; `run-board-sound-palettes-codec.ts` → `SPU_RENDER`).
- A noise-main sound (static, an explosion) → the console chip's noise (a one-shot noise sample, the noise generator), never a source model of lines (the user's rule, 2026-12-09; `run-board-sound-codec-cue-hiss.ts` → `HISS_CHIP`).
- A theme imitating a console → play its sounds as that console does: an instrument (a sample from a
  measured harmonic recipe at its native rate) keyed on as a note (speed, ADSR, length)
  (the user's rule, 2026-12-09; `run-board-sound-codec-console.ts`).
- A console or cartridge with a sound chip (MSX PSG/SCC/FM, PS1 SPU, Famicom APU, VRC6/7, N163, FDS,
  MMC5) → identify it from the measurement and play the sound as that chip does, the data the chip's
  values (the user's rule, 2026-12-09).
- A console's event-locked noise (ADPCM grain) → the instrument's own; capture hiss never
  (the user's rule, 2026-12-09; `run-board-sound-codec-console.ts`).
- A sound chip's model → its console's analogue output stage too (AC coupling, low-pass), fitted by the clip's per-kHz band shape; a raw chip at 48 kHz is brighter than the console (2026-12-09; the TICK's noise, `run-board-sound-codec-psg.ts`).
- Measured levels on a chip's volume steps → the channel's full scale a high quantile of its levels, never one loud knot: notes held on a step boundary flip a whole step with the measurement's ripple (2026-12-09; the TRILL, `run-board-sound-codec-psg.ts`).
- A sample played on the SPU (loop join, line phases, the Gaussian read's loss) → `run-board-sound-codec-spu.ts` → `ChipNote`, `looped_pcm` (2026-12-09; the whine).
- A flat non-periodic band over a PS1 cue's lines → the SPU noise generator, `run-board-sound-codec-spu.ts` → `NoiseClock` (2026-12-09; the whine's sparkle).
- A PS1 sample's low band over the clip → its coding error's shape, `run-board-sound-codec-spu.ts` → `ERROR_FEEDBACK` (2026-12-09; the whine).
- A PS1 sample's top line near `rate/2`, its image in the clip → a sample at twice the rate with the images as lines, its family coded alike (a part only the capture has, the images kept), `run-board-sound-codec-cue-confirm.ts` → `CONFIRM_RIP_CHIP`, `run-board-sound-codec-instruments-common.ts` → `rip_coded` (2026-12-10; the confirm).
- A PS1 noise sound → a one-shot 22.05 kHz ADPCM noise sample, `run-board-sound-codec-spu.ts` → `grain_sampled` (2026-12-09; the hiss).
