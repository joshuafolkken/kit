import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import {
	run_board_theme_addon_api,
	type Palette,
	type Sound,
} from '#scripts/run/board/theme/addon/run-board-theme-addon-api'

// The ghost board's palette: high chirps and data noise, the kind and texture of its work's sound,
// never a melody or a figure of notes from it. Its letter and typed end are written out as its typing
// loop and typed-end WAVs by `voices_of`.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { beep, hiss, one, rest } = run_board_theme_addon_api
// `voices_of` writes WAVs, so it stays off the stateless entry until the add-on contract carries it.
const { voices_of } = run_board_sound_palettes_extra

// A very short, very high tick with a breath of noise a letter; a rising chirp as a line ends.
const GHOST_LETTER: Sound = {
	peak: 0.1,
	layers: [[beep(3000, 5, 'sine', { decay_ms: 3 })], [hiss(3, 2, 4)]],
}
const GHOST_END: Sound = one(0.09, beep(2400, 60, 'sine', { to_hz: 3200, decay_ms: 40 }))

const GHOST: Palette = {
	name: 'ghost',
	notice: {
		call: one(
			0.16,
			beep(1800, 90, 'sine', { to_hz: 2600 }),
			rest(50),
			hiss(120, 80, 6),
			rest(50),
			beep(2600, 140, 'sine', { to_hz: 1800, decay_ms: 100 }),
		),
		bed: {
			peak: 0.07,
			from_gain: 0.5,
			drone: { wave: 'sine', hz: 200, to_hz: 520 },
			pulse: {
				wave: 'noise',
				hz: 0,
				to_hz: 0,
				ms: 10,
				every_ms: 300,
				to_every_ms: 90,
				jitter: 0.4,
			},
		},
		peak: {
			peak: 0.22,
			layers: [
				[beep(2093, 350, 'sine', { decay_ms: 250 })],
				[beep(3136, 350, 'sine', { decay_ms: 150 })],
				[hiss(200, 120, 3)],
			],
		},
		blink: one(0.14, beep(2600, 25, 'sine')),
		close: one(
			0.12,
			beep(1300, 120, 'sine', { to_hz: 2000 }),
			beep(2000, 200, 'sine', { decay_ms: 150 }),
		),
	},
	row: {
		start: one(0.11, hiss(90, 60, 12)),
		during: {
			peak: 0.05,
			from_gain: 1,
			pulse: { wave: 'noise', hz: 0, to_hz: 0, ms: 4, every_ms: 60, to_every_ms: 60, jitter: 0.5 },
		},
		end: one(0.11, beep(2000, 180, 'sine', { to_hz: 2800, decay_ms: 130 })),
	},
	progress_end: GHOST_END,
	appear: one(0.1, beep(2400, 160, 'sine', { decay_ms: 120 })),
	vanish: one(0.1, hiss(500, 350, 13)),
}

const run_board_theme_ghost_sound = {
	GHOST,
	GHOST_VOICES: voices_of('ghost', GHOST_LETTER, GHOST_END),
}

export { run_board_theme_ghost_sound }
