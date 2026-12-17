import type { Palette } from './run-board-sound-score'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The other boards' palettes (joshuafolkken/kit#8917): nixie's relays and clear tubes; codec's and
// skynet's are their own (`run-board-sound-palettes-<theme>.ts`).
// A work's sounds made for it before (`run-board-sound-<work>.ts`) are kept as its call, typed end and
// clicks. Each is the kind and texture of its work's sound, never a melody or a figure of notes from it.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { beep, hiss, mix, one, rest } = run_board_sound_voice

// A relay click: a noise attack under a low ring, the ring 0.6 of the mix.
const CLICK: Segment = mix(hiss(6, 2, 8917), beep(180, 30, 'sine', { decay_ms: 9 }), 0.6)
// A settled digit: a clear high tone with a faint octave above, 0.2 of the mix.
const SETTLE: Segment = mix(
	beep(1568, 110, 'sine', { decay_ms: 45 }),
	beep(3136, 110, 'sine', { decay_ms: 45 }),
	0.2,
)
// The NOTICE's call: a low hum rising to a high tone, then that tone held a moment.
const RISE: Sound['layers'][number] = [
	beep(110, 600, 'triangle', { to_hz: 880 }),
	beep(880, 220, 'sine', { decay_ms: 120 }),
]

// A segment twice, a short rest between.
function twice(segment: Segment): Sound['layers'][number] {
	return [segment, rest(60), segment]
}

const NIXIE: Palette = {
	name: 'nixie',
	notice: {
		call: one(0.16, ...RISE),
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
		blink: one(0.14, CLICK),
		close: one(0.12, SETTLE),
	},
	row: {
		start: one(0.11, ...twice(CLICK)),
		during: {
			peak: 0.05,
			from_gain: 1,
			pulse: { wave: 'noise', hz: 0, to_hz: 0, ms: 5, every_ms: 45, to_every_ms: 45, jitter: 0.3 },
		},
		end: one(0.11, beep(2093, 150, 'sine', { decay_ms: 80 })),
	},
	progress_end: one(0.09, SETTLE),
	appear: one(0.1, SETTLE),
	vanish: one(0.1, beep(240, 400, 'triangle', { to_hz: 60, decay_ms: 250 })),
}

// CLICK, SETTLE and RISE are also nixie's typing, typed-end and NOTICE voices
// (`run-board-sound-nixie.ts`), one source for both.
const run_board_sound_palettes_more = {
	CLICK,
	NIXIE,
	RISE,
	SETTLE,
}

export { run_board_sound_palettes_more }
