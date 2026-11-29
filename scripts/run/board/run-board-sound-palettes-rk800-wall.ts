import { run_board_sound_palettes_rk800_scan } from './run-board-sound-palettes-rk800-scan'
import { run_board_sound_palettes_rk800_voice } from './run-board-sound-palettes-rk800-voice'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The rk800 board's NOTICE sounds: the wall of orders breaking, sound by sound. Source: video
// v9C24l-zNEs (Stormy Night), 197.50 s — the freeze — to 225.46 s, each sound at the second its
// comment names; partials, lengths, envelopes and inner spacings are the measured ones, and a value
// the measurement lacks is marked "chosen". A level is the sound's measured dB under the scene's
// loudest, the shatter. The scene's low chord, its line near 700 Hz and its thin high tones are
// lines held under the scene and are not in this file — what of them is built lies beside it
// (`run-board-sound-palettes-rk800-bed.ts`, `-tones.ts`), which the user judged sound effects,
// not a tune, kept as measured (2026-11-29); the wall cutting in and the prompt appearing are silent
// in the scene.
//
// Noise: the shared noise is white and unfiltered. The crashes and the shatter are full-band in the
// scene; their measured bumps are laid over the noise as clusters of partials.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { through } = run_board_sound_palettes_rk800_scan
const { compound, partials, shaped } = run_board_sound_palettes_rk800_voice
const { hiss, sound_samples } = run_board_sound_voice

// Each sound's measured level beside the shatter's loudest moment (218.40 s).
const LEVEL = {
	crack: 0.56,
	colour: 0.5,
	crash_two: 0.45,
	crash_one: 0.32,
	crackle: 0.32,
	stutter: 0.2,
	objective: 0.019,
	lead: 0.008,
}

// White noise for `ms` under an envelope that takes each sample's place in the whole (0 to 1).
function noise(ms: number, seed: number, gain: (share: number) => number): Sound {
	const flat: Sound = { peak: 1, layers: [[hiss(ms, ms * 8, seed)]] }

	function samples(): Array<number> {
		return sound_samples(flat).map((value, index, all) => value * gain(index / all.length))
	}

	return { peak: 1, layers: [[{ samples }]] }
}

const CLICK: Sound = { peak: 1, layers: [[hiss(6, 4, 3)]] }

// The freeze (197.58 s): a low thud with a fast attack and three clicks on it, then — the room's
// ambience cut — a faint tone and its two overtones held six tenths of a second. Chosen: the
// thud's length past its measured peaks.
const FREEZE = compound(
	1,
	[
		0,
		1,
		shaped(
			350,
			[
				[65, 1],
				[172, 0.71],
				[108, 0.52],
				[140, 0.47],
			],
			through([
				[0.06, 1],
				[0.57, 0.6],
				[1, 0],
			]),
		),
	],
	[0, 0.02, CLICK],
	[120, 0.02, CLICK],
	[200, 0.03, CLICK],
	[220, 0.002, partials(600, 300, [4166, 1], [8328, 0.9], [12_490, 0.8])],
)

// The stutter (207.85–208.65 s): thirteen gritty grains. Chosen: each gap, inside the measured 30
// to 110 thousandths of a second, and a grain's length.
const STUTTER_AT = [0, 40, 110, 150, 240, 290, 370, 400, 480, 590, 640, 720, 800]
const GRAIN = partials(25, 12, [4145, 1], [3176, 0.58], [1238, 0.6])
const STUTTER = compound(1, ...STUTTER_AT.map((at_ms) => [at_ms, 1, GRAIN] as const))

// A crash's bumps over its noise: 3.6–3.8 kHz the strongest, 549–657 Hz, and the low end.
const BUMPS = [
	[3600, 1],
	[3700, 1],
	[3800, 1],
	[549, 0.5],
	[657, 0.5],
	[43, 0.7],
	[112, 0.4],
	[215, 0.4],
] as const

// A crash (209.07 s; 212.92 s): a wall of full-band noise up in 75 thousandths of a second, held
// for `hold_ms`, dying over about a second, and a sharp crack `crack_ms` in (209.45 s; 213.42 s).
function crash(hold_ms: number, crack_ms: number, level: number): Sound {
	const ms = 75 + hold_ms + 1000
	const gain = through([
		[75 / ms, 1],
		[(75 + hold_ms) / ms, 1],
		[1, 0],
	])

	return compound(
		1,
		[0, level, noise(ms, 21, gain)],
		[0, level * 0.5, shaped(ms, BUMPS, gain)],
		[crack_ms, LEVEL.crack, CLICK],
	)
}

const CRASH_ONE = crash(250, 380, LEVEL.crash_one)
const CRASH_TWO = crash(500, 500, LEVEL.crash_two)

// Crash two's lead-in (212.54–212.88 s): a small crackle near 2.5–2.9 kHz. Chosen: its grains'
// moments inside the measured 60 to 160 thousandths apart.
const LEAD_GRAIN = partials(25, 12, [2509, 1], [2875, 1])
const LEAD = compound(1, ...[0, 100, 180, 340].map((at_ms) => [at_ms, 1, LEAD_GRAIN] as const))

// The cracks radiating (214.71–218.09 s): fifteen irregular crackle grains, not quickening. The
// board has room for the last five before the shatter, at their measured moments before it
// (217.06, 217.21, 217.46, 217.89, 218.09 s). Chosen: a grain's length.
const CRACKLE_BEFORE_MS = [1060, 910, 660, 230, 30]
const CRACKLE_GRAIN = partials(40, 20, [727, 1], [2627, 0.8], [2735, 0.8], [2896, 0.8])

// The shatter (218.12 s), the scene's loudest: noise swelling over three tenths of a second, about
// 1.2 s in all, a low end at 43 and 65 Hz, and glass dots scattered through it — 11404 Hz the
// strongest. Chosen: the low end's level beside the noise (it shares its band with the held lines).
function glass(hz: number): Sound {
	return partials(45, 22, [hz, 1])
}

const SWELL = through([
	[0.02, 0.28],
	[0.23, 1],
	[0.35, 0.45],
	[0.75, 0.25],
	[1, 0],
])
const SHATTER = compound(
	1,
	[0, 1, noise(1200, 23, SWELL)],
	[
		0,
		0.6,
		shaped(
			1200,
			[
				[43, 1],
				[65, 1],
			],
			SWELL,
		),
	],
	[230, 0.19, glass(11_404)],
	[280, 0.07, glass(9069)],
	[530, 0.083, glass(11_501)],
	[580, 0.07, glass(8417)],
)

// Colour returning (219.56 s): a swell like a sound reversed, building over four tenths of a second
// and stopping, with a 54 Hz thump. Chosen: the thump's level and length.
const COLOUR = compound(
	LEVEL.colour,
	[
		0,
		1,
		noise(
			520,
			27,
			through([
				[0, 0.25],
				[0.75, 1],
				[0.9, 0.45],
				[1, 0],
			]),
		),
	],
	[
		250,
		0.6,
		shaped(
			300,
			[[54, 1]],
			through([
				[0.1, 1],
				[1, 0],
			]),
		),
	],
)

// The objective stamped (225.46 s): a beep at 8495 Hz, then 7664 and 8872 Hz alternating.
const OBJECTIVE = compound(
	LEVEL.objective,
	[0, 1, partials(40, 20, [8495, 1])],
	[160, 0.24, partials(40, 20, [7664, 1])],
	[200, 0.38, partials(40, 20, [8872, 1])],
	[240, 0.32, partials(40, 20, [7663, 1])],
)

const run_board_sound_palettes_rk800_wall = {
	COLOUR,
	CRACKLE_BEFORE_MS,
	CRACKLE_GRAIN,
	CRASH_ONE,
	CRASH_TWO,
	FREEZE,
	LEAD,
	LEVEL,
	OBJECTIVE,
	SHATTER,
	STUTTER,
}

export { run_board_sound_palettes_rk800_wall }
