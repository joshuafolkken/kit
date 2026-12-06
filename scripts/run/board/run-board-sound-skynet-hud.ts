import type { Cue } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// The skynet theme's NOTICE bed: the HUD tones of The Terminator's (1984) vision in the motel room
// (video zqNUtAar0s4, 49.35-53.2 s; read from its cleanest clip, HUD tones only; the same family at
// 34.8-39.5 s and on VrsspTTpApI 105.4-110 s). Two layers of pure tones sound at once, each holding one
// of a few pitches and stepping to another: the lower among ~4.7 / 5.0 / 5.3 / 5.6 kHz, the upper
// among ~6.6 / 7.1 / 7.5 kHz, at ~0.3 of the lower's level. Each step below is as read from the clip,
// in the order it plays them; the bed plays the cycle round.
// The constant lines near 4 kHz and 8.5 kHz are the vision's own tone (`vision_cues`), not part of
// this bed; the tones' flutter is `FLUTTER_DEPTH`'s.
// Several pitches in turn: flagged to the user as possibly heard as a phrase (theme-sound.md → "The
// original's sound").

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { joined, SAMPLE_RATE, silence, tone } = run_board_sound_shape
const { at_level } = run_board_sound_voice

// A step: its pitch (0: silent) and how long it holds.
type Step = readonly [hz: number, ms: number]

// The lower layer, from the clip's first held tone.
const LOWER: ReadonlyArray<Step> = [
	[4720, 450],
	[5610, 75],
	[4720, 75],
	[5610, 100],
	[4685, 375],
	[4966, 125],
	[5360, 100],
	[5260, 400],
	[4690, 275],
	[4932, 50],
	[5296, 50],
	[4960, 225],
	[5260, 350],
	[5045, 275],
	[4730, 450],
	[5292, 50],
	[4960, 400],
	[5350, 125],
]

// The upper layer, a step after the lower's start; silent where it falls under the floor on the clip.
const UPPER: ReadonlyArray<Step> = [
	[0, 30],
	[7080, 275],
	[7535, 100],
	[7580, 150],
	[6607, 25],
	[7445, 175],
	[7085, 325],
	[6982, 125],
	[7441, 150],
	[7525, 175],
	[6690, 50],
	[7540, 125],
	[7450, 100],
	[6612, 150],
	[7080, 325],
	[0, 150],
	[7070, 475],
	[7583, 50],
	[6720, 75],
	[7447, 175],
	[7515, 275],
	[7380, 50],
	[0, 420],
]

// The upper layer's level beside the lower's, as on the clip: band RMS over both motel clips (6.5-7.7
// against 4.55-5.75 kHz), the upper ~6.8 dB under the lower.
const UPPER_LEVEL = 0.58

// The tones' flutter, measured full-band on both motel clips (eight held steps, each tone's own
// band): every tone is gated, one burst per ~161 of its own cycles (29.3 Hz at 4.7 kHz, 32.8 Hz at
// 5.26 kHz, 46.6-46.9 Hz at 7.5 kHz), steady to a few degrees from cycle to cycle, closed to the
// noise floor between bursts. A burst rises at once (`FLUTTER_RISE`), holds, and fades over about a
// quarter of the period; near its top for about a quarter of the period. The pitch does not
// waver (under ±20 cents, the noise), both layers flutter at their own rates, and the vision's tone
// (`vision_cues`) does not flutter. Each step's gate opens at the step's start.
// `FLUTTER_DEPTH` 1 closes the gate fully, as measured; 0 is the bed without flutter; between softens it.
const FLUTTER_DEPTH = 1
const FLUTTER_CYCLES = 161
const FLUTTER_RISE = (2 * SAMPLE_RATE) / 1000
// Where in the period the fade starts, and how long it takes: shares of the period.
const FLUTTER_HOLD = 0.18
const FLUTTER_FADE = 0.25

// The flutter's gain at sample `index` of a tone at `hz`: each period a burst that rises, holds and
// fades, closed to `1 - FLUTTER_DEPTH` between.
function flutter_gain(index: number, hz: number): number {
	const period = (FLUTTER_CYCLES * SAMPLE_RATE) / hz
	const at = index % period
	const fade = (period * (FLUTTER_HOLD + FLUTTER_FADE) - at) / (period * FLUTTER_FADE)
	const open = Math.max(0, Math.min(1, at / FLUTTER_RISE, fade))

	return 1 - FLUTTER_DEPTH * (1 - open)
}

// One step's tone at `level`, fluttering.
function step_tone(hz: number, ms: number, level: number): Samples {
	return tone({ hz, ms, wave: 'sine' }).map(
		(value, index) => value * level * flutter_gain(index, hz),
	)
}

function stepped(steps: ReadonlyArray<Step>, level: number): Samples {
	const parts = steps.map(([hz, ms]) => (hz === 0 ? silence(ms) : step_tone(hz, ms, level)))

	return joined(...parts)
}

// One cycle of both layers sounding together.
function cycle(): Samples {
	const lower = stepped(LOWER, 1)
	const upper = stepped(UPPER, UPPER_LEVEL)

	for (let index = 0; index < lower.length; index += 1) {
		lower[index] = (lower[index] ?? 0) + (upper[index] ?? 0)
	}

	return lower
}

// The bed `ms` long: the cycle played round, a fresh array each call.
function bed(ms: number): Samples {
	const round = cycle()
	const out = silence(ms)

	for (let at = 0; at < out.length; at += round.length) {
		out.set(round.subarray(0, out.length - at), at)
	}

	return out
}

// The vision's own tone — T2's HUD, on with the POV and off at its cuts, in every vision scene (video
// XPtVZ69lomk from 67.78 s, measured full-band; the bar scene's typing and the biker's ROW over it):
// a steady ~3.97 kHz line with a ~8.48 kHz line about 8 dB under it, coming on ~0.13 s after the
// vision's cut. Its level as measured beside the typing tick (band RMS, the tick's loudest frame
// against the tone's mean, 68.8-70.66 s): 13.2 dB under the tick. Plays under the PROGRESS at that
// level, and under the ROW and the NOTICE at their scenes' own (`peak`).
const VISION_LAG_MS = 130
const VISION_UPPER = 0.4
const VISION_LEVEL = 0.012

// The vision's tone for an event `ms` long, as a cue from `from_ms` (by default the film's lag after
// the vision's cut) to the event's end, at `peak` where a scene has its own level.
function vision_cues(
	ms: number,
	from_ms = VISION_LAG_MS,
	peak = VISION_LEVEL * (1 + VISION_UPPER),
): Array<Cue> {
	const held = Math.max(0, ms - from_ms)
	const upper = { tone: { hz: 8480, ms: held, wave: 'sine' as const } }
	const layers = [
		[{ tone: { hz: 3970, ms: held, wave: 'sine' as const } }],
		[at_level(VISION_UPPER, upper)],
	]

	return [{ at_ms: from_ms, sound: { peak, layers } }]
}

const run_board_sound_skynet_hud = { bed, vision_cues }

export { run_board_sound_skynet_hud }
