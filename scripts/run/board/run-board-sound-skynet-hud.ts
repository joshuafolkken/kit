import { run_board_sound_shape, type Samples } from './run-board-sound-shape'

// The skynet theme's NOTICE bed: the HUD tones of The Terminator's (1984) vision in the motel room
// (video zqNUtAar0s4, 49.35-53.2 s; read from its cleanest clip, HUD tones only; the same family at
// 34.8-39.5 s and on VrsspTTpApI 105.4-110 s). Two layers of pure tones sound at once, each holding one
// of a few pitches and stepping to another: the lower among ~4.7 / 5.0 / 5.3 / 5.6 kHz, the upper
// among ~6.6 / 7.1 / 7.5 kHz, at ~0.3 of the lower's level. Each step below is as read from the clip,
// in the order it plays them; the bed plays the cycle round.
// The constant lines near 4 kHz and 8.5 kHz on every upload are taken for upload artifacts and not
// built; the faint low ripple's depth was not measured and is not built.
// Several pitches in turn: flagged to the user as possibly heard as a phrase (theme-sound.md → "The
// original's sound").

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { joined, silence, tone } = run_board_sound_shape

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

// The upper layer's level beside the lower's, as on the clip.
const UPPER_LEVEL = 0.3

function stepped(steps: ReadonlyArray<Step>, level: number): Samples {
	const parts = steps.map(([hz, ms]) =>
		hz === 0 ? silence(ms) : tone({ hz, ms, wave: 'sine' }).map((value) => value * level),
	)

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

const run_board_sound_skynet_hud = { bed }

export { run_board_sound_skynet_hud }
