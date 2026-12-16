import { run_board_sound_nixie } from './run-board-sound-nixie'
import type { Palette } from './run-board-sound-score'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The other boards' palettes (joshuafolkken/kit#8917): nixie's relays and clear tubes; codec's and
// skynet's are their own (`run-board-sound-palettes-<theme>.ts`).
// A work's sounds made for it before (`run-board-sound-<work>.ts`) are kept as its call, typed end and
// clicks. Each is the kind and texture of its work's sound, never a melody or a figure of notes from it.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { beep, rest } = run_board_sound_voice

function one(peak: number, ...segments: Sound['layers'][number]): Sound {
	return { peak, layers: [segments] }
}

function made(peak: number, samples: () => Samples): Sound {
	return one(peak, { samples })
}

// A made sound twice, a short rest between.
function twice(samples: () => Samples): Sound['layers'][number] {
	return [{ samples }, rest(60), { samples }]
}

const NIXIE: Palette = {
	name: 'nixie',
	notice: {
		call: made(0.16, run_board_sound_nixie.rise),
		bed: {
			peak: 0.08,
			from_gain: 0.5,
			drone: { wave: 'triangle', hz: 60, to_hz: 240 },
			pulse: { wave: 'noise', hz: 0, to_hz: 0, ms: 6, every_ms: 400, to_every_ms: 150 },
		},
		peak: {
			peak: 0.22,
			layers: [
				[beep(1568, 300, 'sine', { decay_ms: 200 })],
				[beep(3136, 300, 'sine', { decay_ms: 120 })],
			],
		},
		blink: made(0.14, run_board_sound_nixie.click),
		close: made(0.12, run_board_sound_nixie.settle),
	},
	row: {
		start: one(0.11, ...twice(run_board_sound_nixie.click)),
		during: {
			peak: 0.05,
			from_gain: 1,
			pulse: { wave: 'noise', hz: 0, to_hz: 0, ms: 5, every_ms: 45, to_every_ms: 45, jitter: 0.3 },
		},
		end: one(0.11, beep(2093, 150, 'sine', { decay_ms: 80 })),
	},
	progress_end: made(0.09, run_board_sound_nixie.settle),
	appear: made(0.1, run_board_sound_nixie.settle),
	vanish: one(0.1, beep(240, 400, 'triangle', { to_hz: 60, decay_ms: 250 })),
}

const run_board_sound_palettes_more = {
	NIXIE,
}

export { run_board_sound_palettes_more }
