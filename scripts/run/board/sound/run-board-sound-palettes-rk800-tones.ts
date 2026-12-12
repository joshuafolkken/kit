import {
	run_board_sound_palettes_rk800_lines,
	type Line,
} from './run-board-sound-palettes-rk800-lines'

// The thin high tones of the wall scene, as measured (video v9C24l-zNEs; the user's decision,
// 2026-11-29), each a line of `run-board-sound-palettes-rk800-lines.ts`: two chords of thin sines
// that take turns — 5526 with 6598 Hz (199.5–201.5 s, and again from 224 s), then 5641, 6441, 7373
// and 3335 Hz (203.5–207 s; again at 228.5–231 s, past the board's NOTICE). Music or the scene's
// ambience — the measurement could not tell. The user's judgement (2026-11-29): a sound effect, not
// a tune — they stay as measured, unarranged (`.claude-theme/skills/board-theme-author/theme-sound.md` → "The
// original's sound").
//
// Measured on a 0.19 s window at half-second steps; a level is the line's own dB at that second.
// They are some 51 to 60 dB under the shatter: as measured they are next to silent on the board.
// The second chord's three seconds fall between the wall cutting in and the stutter, which the
// board plays a tenth of a second apart.
//
// Unconfirmed, and left out: the tones from the stutter to three seconds after the shatter
// (208–221 s), where the wall's noise covers them.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { OFF, held } = run_board_sound_palettes_rk800_lines

const FIRST_LOW: Line = {
	hz: 5526,
	points: [
		[199, OFF],
		[199.5, -84.2],
		[200, -75.3],
		[200.5, -76.6],
		[201, -80.5],
		[201.5, -78.4],
		[202, OFF],
		[223.5, OFF],
		[224, -84.6],
	],
}

const FIRST_HIGH: Line = {
	hz: 6598,
	points: [
		[199, OFF],
		[199.5, -82.5],
		[200, -78.8],
		[200.5, -76.4],
		[201, -79.6],
		[201.5, -82.2],
		[202, OFF],
		[223.5, OFF],
		[224, -86.2],
	],
}

const SECOND: ReadonlyArray<Line> = [
	{
		hz: 5641,
		points: [
			[203, OFF],
			[203.5, -75.6],
			[204, -78.2],
			[204.5, -71.6],
			[205, -68],
			[205.5, -76.4],
			[206, -73.6],
			[206.5, -87.5],
			[207, OFF],
		],
	},
	{
		hz: 6441,
		points: [
			[203, OFF],
			[203.5, -80.1],
			[204, -70.8],
			[204.5, -72.1],
			[205, -79.8],
			[205.5, -73.3],
			[206, -80.4],
			[206.5, OFF],
		],
	},
	{
		hz: 7373,
		points: [
			[203.5, OFF],
			[204, -81.9],
			[204.5, -81.2],
			[205, -79.4],
			[205.5, -85],
			[206, OFF],
		],
	},
	{
		hz: 3335,
		points: [
			[203.5, OFF],
			[204, -83.9],
			[204.5, -84.5],
			[205, -75.9],
			[205.5, -74.3],
			[206, -73.5],
			[206.5, -78.1],
			[207, -85.2],
			[207.5, OFF],
		],
	},
]

const LINES = [FIRST_LOW, FIRST_HIGH, ...SECOND]

// The scene's thin high tones for a NOTICE `ms` long, the shatter's loudest at `full`.
function tones(ms: number, full: number): ReturnType<typeof held> {
	return held(LINES, ms, full)
}

const run_board_sound_palettes_rk800_tones = { LINES, tones }

export { run_board_sound_palettes_rk800_tones }
