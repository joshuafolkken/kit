import type { Band } from './run-board-sound-filter'
import type { Cue } from './run-board-sound-score'
import { run_board_sound_skynet_film } from './run-board-sound-skynet-film'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// ENDING — T2's final shutdown, the T-800's vision switching off, as the film plays it, in its order.
// Measured full-band on LAPo1dgrHms from 23.6 s (https://youtu.be/LAPo1dgrHms?t=23, the cleanest),
// cross-checked on cmmbBo8RYoE from 160 s, HxODvGNhMQA from 64 s and YnIFq2VAUzE from 0 s. That
// upload runs ~4% fast (its steady tone 4.15 kHz, 3.98-4.0 kHz on the other three — a PAL speed-up),
// so every value here is its reading brought back to the film's speed: pitch ÷ 1.042, time × 1.042.
// What the scene plays, picture by picture (lap seconds): the data screen with its typing ticks and a
// steady ~4 kHz tone; noise bursts as it glitches; a Λ chirp as the picture squeezes to a line (2.15-
// 2.55 s, its top on the line); a click with a short swirl (3.05 s) as the line draws in to the dot;
// then the glide — a fundamental falling ~2.45 kHz → ~0.79 kHz, steep first and slowing, with a
// double ~6.5% below it, its 2nd and 3rd partials, and their images mirrored above ~3.84 kHz (the
// original carries its band's images: every upload shows the rising curves), swelling to the dot's
// end and fading past black (3.05-4.5 s). The scene's score and rumble under 400 Hz is not built.
// On the board: the lead-in while the picture closes, the Λ with its top on the line, the click and
// glide on the line drawing in, each at its own length; the board's line phase is 0.6 s to the
// film's ~0.83, so the Λ sits 0.14 s nearer the glide than in the film, and the dot shows 0.05 s later
// than the film's after the click; black falls where the film's does (within 0.01 s).
// Departures: the bursts are oeBxKWZLyis 245.6 s's (kept from the earlier build); the ticks are the
// typing tick (`LETTER`, the bar scene's) at this scene's 0.057 s pace, which the scene's ticks match
// (2.35 / 1.87 / 2.57 kHz) — their level and decay as the bar scene's; the glide's noise-like
// roughness is left to the beating of its double; the levels are the measured ones under one peak.
// Unchecked by ear.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { TICK_MS } = run_board_theme_host_state
const { BURST_BAND, HELD_MS, LETTER, LETTER_MS } = run_board_sound_skynet_film
const { family } = run_board_sound_trace
const { at_level, band_hiss, rest } = run_board_sound_voice
// The images above the original's band: the glide's mirror, and the swirl's (read 7.86 kHz at speed).
const GLIDE_MIRROR_HZ = 7680
const SWIRL_MIRROR_HZ = 7545
// The click and the Λ's noise: the click 1-8 kHz, the Λ's above 4 kHz. Filled: first-order edges.
const CLICK_BAND: Band = { low_hz: 1000, high_hz: 8000 }
const HIGH_BAND: Band = { low_hz: 4000, high_hz: 15_000 }

// The glide's fundamental, ms from the click.
const GLIDE_PITCH: ReadonlyArray<Knot> = [
	[30, 2448],
	[155, 2227],
	[260, 1958],
	[365, 1690],
	[470, 1546],
	[595, 1354],
	[720, 1210],
	[845, 1080],
	[925, 970],
	[1010, 893],
	[1135, 787],
	[1220, 797],
	[1510, 773],
]

// The levels as read (amplitude), each partial's own.
const GLIDE: ReadonlyArray<Partial> = [
	{
		ratio: 1,
		levels: [
			[30, 0],
			[155, 0.006],
			[260, 0.012],
			[365, 0.02],
			[470, 0.023],
			[595, 0.025],
			[720, 0.036],
			[845, 0.06],
			[925, 0.06],
			[1010, 0.035],
			[1135, 0.022],
			[1220, 0.006],
			[1510, 0.004],
			[1600, 0],
		],
	},
	// The double, ~6.5% below, at ~0.6 of the fundamental (read 0.92-0.95 of it).
	{
		ratio: 0.935,
		levels: [
			[30, 0],
			[365, 0.012],
			[720, 0.022],
			[845, 0.035],
			[1010, 0.02],
			[1220, 0],
		],
	},
	{
		ratio: 1,
		mirror_hz: GLIDE_MIRROR_HZ,
		levels: [
			[155, 0],
			[260, 0.0015],
			[1010, 0.0015],
			[1135, 0],
		],
	},
]

// The second sweep, from ~3.4 kHz a third of a second after the first, falling slower.
const SECOND_PITCH: ReadonlyArray<Knot> = [
	[365, 3370],
	[450, 3096],
	[530, 2838],
	[615, 2625],
	[700, 2430],
	[825, 2371],
	[905, 2242],
	[990, 2108],
	[1075, 1971],
	[1155, 1841],
	[1240, 1690],
	[1325, 1578],
	[1405, 1510],
	[1490, 1425],
	[1615, 1460],
]
const SECOND_LEVELS: ReadonlyArray<Knot> = [
	[365, 0],
	[450, 0.012],
	[530, 0.018],
	[615, 0.025],
	[700, 0.02],
	[825, 0.012],
	[905, 0.017],
	[990, 0.018],
	[1240, 0.015],
	[1325, 0.013],
	[1405, 0.009],
	[1490, 0.009],
	[1615, 0.005],
	[1700, 0],
]
const SECOND: ReadonlyArray<Partial> = [
	{ ratio: 1, levels: SECOND_LEVELS },
	{
		ratio: 1,
		mirror_hz: GLIDE_MIRROR_HZ,
		levels: SECOND_LEVELS.map(([ms, level]) => [ms, level / 8]),
	},
]

// The third sweep, from ~3.4 kHz again, short and faint.
const THIRD_PITCH: ReadonlyArray<Knot> = [
	[780, 3401],
	[865, 3152],
	[990, 3044],
	[1115, 2804],
	[1200, 2538],
	[1280, 2295],
	[1365, 2231],
	[1460, 2300],
]
const THIRD: Partial = {
	ratio: 1,
	levels: [
		[780, 0],
		[865, 0.006],
		[990, 0.006],
		[1200, 0.008],
		[1280, 0.007],
		[1365, 0.004],
		[1460, 0],
	],
}

// The swirl at the click: a short fall and a step back up, and its image.
const SWIRL_PITCH: ReadonlyArray<Knot> = [
	[0, 3216],
	[20, 3093],
	[40, 3035],
	[60, 3033],
	[95, 3275],
	[150, 3274],
]
const SWIRL_LEVELS: ReadonlyArray<Knot> = [
	[0, 0],
	[20, 0.02],
	[40, 0.024],
	[60, 0.02],
	[95, 0.012],
	[135, 0.005],
	[150, 0],
]
const SWIRL: ReadonlyArray<Partial> = [
	{ ratio: 1, levels: SWIRL_LEVELS },
	{
		ratio: 1,
		mirror_hz: SWIRL_MIRROR_HZ,
		levels: SWIRL_LEVELS.map(([ms, level]) => [ms, level * 0.6]),
	},
]

// The Λ chirp, ms from its start: up to its top on the line, then down.
const LAMBDA_PITCH: ReadonlyArray<Knot> = [
	[0, 2496],
	[40, 2976],
	[85, 3389],
	[145, 3936],
	[190, 4099],
	[210, 3552],
	[230, 1872],
	[315, 1440],
	[355, 1181],
	[440, 1200],
]
const LAMBDA_LEVELS: ReadonlyArray<Knot> = [
	[0, 0],
	[40, 0.013],
	[85, 0.023],
	[145, 0.027],
	[190, 0.023],
	[210, 0.014],
	[230, 0.014],
	[315, 0.01],
	[355, 0.012],
	[420, 0.006],
	[440, 0],
]

function traced(pitch: ReadonlyArray<Knot>, partials: ReadonlyArray<Partial>): Segment {
	return { samples: () => family(pitch, partials) }
}

// The lead-in while the picture shows: the typing ticks every 0.057 s up to the line, the steady tone
// on to the click, drifting from 3.99 to 3.85 kHz and fading — at its level beside the ticks' top.
const TICK_EVERY_MS = 57
const TICKS = 15
const STEADY_PITCH: ReadonlyArray<Knot> = [
	[0, 3990],
	[1300, 3850],
]
const STEADY: Partial = {
	ratio: 1,
	levels: [
		[0, 0],
		[20, 0.9],
		[1000, 0.9],
		[1300, 0],
	],
}

function ticking(layer: ReadonlyArray<Segment>): Array<Segment> {
	return Array.from({ length: TICKS }, () => [...layer, rest(TICK_EVERY_MS - LETTER_MS)]).flat()
}

const LEAD_IN: Sound = {
	peak: 0.04,
	layers: [...LETTER.layers.map((layer) => ticking(layer)), [traced(STEADY_PITCH, [STEADY])]],
}

const LAMBDA: Sound = {
	peak: 0.035,
	layers: [
		[traced(LAMBDA_PITCH, [{ ratio: 1, levels: LAMBDA_LEVELS }])],
		[at_level(0.03, band_hiss(HIGH_BAND, 400, 150, 9007))],
	],
}

// The scene's balance read on cmmbBo8RYoE (`run-board-sound-skynet-ending-cues.ts`): beside the
// first sweep, the second ~1.3 dB louder and the click with its swirl ~4.9 dB softer than LAPo1dgrHms
// gave them.
const SHUTDOWN: Sound = {
	peak: 0.1,
	layers: [
		[traced(GLIDE_PITCH, GLIDE)],
		[at_level(1.16, traced(SECOND_PITCH, SECOND))],
		[traced(THIRD_PITCH, [THIRD])],
		[at_level(0.57, traced(SWIRL_PITCH, SWIRL))],
		[at_level(0.057, band_hiss(CLICK_BAND, 25, 8, 9008))],
	],
}

// Kept for the shared tube's ending (`api.tube_off`, the revert in `run-board-theme-skynet.ts`): the
// picture closes over 16 ticks, the line draws in over 12, the dot holds 8 and fades 10
// (`run-board-theme-host-tube.ts`); the Λ's top on the line, the click two ticks before the dot. The
// film-faithful ending's cues: `run-board-sound-skynet-ending-cues.ts`.
const LINE_MS = 16 * TICK_MS
const CLICK_MS = 26 * TICK_MS
const LAMBDA_TOP_MS = 170

const TUBE_ENDING_CUES: ReadonlyArray<Cue> = [
	{ at_ms: 0, sound: LEAD_IN },
	{ at_ms: 0, sound: { peak: 0.07, layers: [[band_hiss(BURST_BAND, 100, HELD_MS, 9003)]] } },
	{ at_ms: 250, sound: { peak: 0.07, layers: [[band_hiss(BURST_BAND, 150, HELD_MS, 9004)]] } },
	{ at_ms: LINE_MS - LAMBDA_TOP_MS, sound: LAMBDA },
	{ at_ms: CLICK_MS, sound: SHUTDOWN },
]

const run_board_sound_skynet_ending = { LAMBDA, SHUTDOWN, TUBE_ENDING_CUES }

export { run_board_sound_skynet_ending }
