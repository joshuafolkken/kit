import { run_board_sound_palettes_rk800_voice } from './run-board-sound-palettes-rk800-voice'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The rk800 board's investigation sounds, action by action: the clue analysis a PROGRESS shows and
// the reconstruction a ROW shows. Source: video JASyd9kQqnM (The Hostage), each sound at the second
// its comment names; pitches, lengths, spacings and levels are the measured ones, sine partials at
// their measured strengths, and a value the measurement lacks is marked "chosen". A part's level is
// its measured dB beside the sound's loudest part. Noise here is white: the shared noise is
// unfiltered, so a measured band (3–12 kHz) is not kept.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { compound, partials, shaped, swell } = run_board_sound_palettes_rk800_voice
const { beep, hiss } = run_board_sound_voice

// Each sound's measured level: the scan entering's glint (14.76 kHz, -33 dB) is 0 dB.
const MEASURED = {
	scan_enter: 1,
	reticle: 0.63,
	prompt: 0.56,
	exit: 0.25,
	complete: 0.16,
	padlock: 0.16,
	found: 0.126,
	gauge: 0.112,
	stamp: 0.089,
}
// An event's sounds keep their measured levels beside one another, the event's loudest at its
// track's peak: PROGRESS's, scan enter, at 0.09; ROW's, the scan mode's boom, at 0.11. Chosen: the
// boom beside the reconstruction's high sounds — measured it is some 24 dB over recon exit (video
// JASyd9kQqnM, 138.63 s beside 236.56 s), which leaves them unheard; recon exit sits at 0.09.
const PROGRESS_TOP = 0.09
const ROW_TOP = 0.11
const ROW_HIGH = 0.09 / MEASURED.exit
const LEVEL = {
	scan_enter: PROGRESS_TOP * MEASURED.scan_enter,
	reticle: PROGRESS_TOP * MEASURED.reticle,
	prompt: PROGRESS_TOP * MEASURED.prompt,
	complete: PROGRESS_TOP * MEASURED.complete,
	gauge: PROGRESS_TOP * MEASURED.gauge,
	exit: ROW_HIGH * MEASURED.exit,
	padlock: ROW_HIGH * MEASURED.padlock,
	found: ROW_HIGH * MEASURED.found,
	stamp: ROW_HIGH * MEASURED.stamp,
}

function from_decibels(decibels: number): number {
	return 10 ** (decibels / 20)
}

// A sine gliding from `hz` to `to_hz` over `ms`.
function glide(hz: number, to_hz: number, ms: number): Sound {
	return { peak: 1, layers: [[beep(hz, ms, 'sine', { to_hz })]] }
}

// A broadband click, as long as measured on the reticle's.
const CLICK: Sound = { peak: 1, layers: [[hiss(6, 4, 3)]] }
// The glint's chord (216.62 s); the scan entering's sparkles take the same strengths — chosen, theirs
// were not measured.
const CHORD = [
	[14_756, 1],
	[7478, 0.27],
	[12_662, 0.13],
] as const

// The reticle's chord under its measured envelope: a low plateau for a third of it, a swell to the
// end, then cut off. The swell's curve is chosen: linear.
function land_gain(share: number): number {
	if (share > 0.92) return (1 - share) / 0.08
	if (share < 0.32) return 0.19

	return 0.19 + (0.81 * (share - 0.32)) / 0.6
}

// Reticle land (216.62 s; the same at 330.69, 334.47, 343.94, 347.12): a click, the chord swelling
// and cut off, a small echo after it. The echo's length was not measured: the plateau's stands in.
const RETICLE_LAND = compound(
	LEVEL.reticle,
	[0, 0.35, CLICK],
	[0, 1, shaped(105, CHORD, land_gain)],
	[155, 0.13, partials(33, 16, ...CHORD)],
)

// The analysis gauge (217.15–218.35 s): nineteen steps rising in pitch, the same every time, each
// with a fixed 12.5 kHz pulse and a 1206 Hz pulse on its beat, all growing louder to the last. The
// board ties a step to the bar, not to the original's beat. A pulse's length is chosen.
const GAUGE_HZ = [
	4740, 5050, 5424, 5888, 6135, 6478, 6700, 7064, 7243, 7405, 7750, 7886, 8202, 8357, 8459, 8600,
	8735, 8995, 9087,
]
// Each line's measured level at the first step and the last, in dB under the last step's loudest.
const GAUGE_DB = { high: [-12, 0], low: [-18, 0], rising: [-19, -12] } as const

function gauge_level(span: readonly [number, number], share: number): number {
	return from_decibels(span[0] + (span[1] - span[0]) * share)
}

// Step `index` (0 to 18) of the gauge.
function gauge_step(index: number): Sound {
	const share = index / (GAUGE_HZ.length - 1)
	const step = partials(
		40,
		20,
		[GAUGE_HZ[index] ?? 0, gauge_level(GAUGE_DB.rising, share)],
		[12_560, gauge_level(GAUGE_DB.high, share)],
		[1206, gauge_level(GAUGE_DB.low, share)],
	)

	return { ...step, peak: LEVEL.gauge * gauge_level(GAUGE_DB.high, share) }
}

const GAUGE_STEPS = GAUGE_HZ.map((_, index) => gauge_step(index))

// Analysis complete (218.37 s; measured on 332.57 s): a 7427 Hz pip, the 13.84 kHz shimmer, the
// 7.6 kHz burst and the pip again — that one take whole. The 7.6 / 7.9 kHz hops of the 337.02 s
// take are not in this one — where built, that take is a sound of its own
// (`ANALYSIS_COMPLETE_HOPS`): laying them into this take would be a figure the source does not play. The
// second pip's level is the first's: its own was not measured.
const ANALYSIS_COMPLETE = compound(
	LEVEL.complete,
	[0, 0.35, partials(60, 30, [7427, 1])],
	[40, 0.45, partials(840, 400, [13_840, 1])],
	[230, 1, partials(130, 65, [7610, 1])],
	[500, 0.35, partials(60, 30, [7430, 1])],
)

// Analysis complete's other take (337.02 s), whole, as measured (the user's decision, 2026-11-29):
// no opening pip — a 7608 Hz burst, then short notes hopping between 7.64 and 7.9 kHz, a 7.37 kHz
// line under three of them, over the 13.84 kHz shimmer. Its loudest lies 2.7 dB over the 332.57 s
// take's. Several pitches in a row: judged a sound effect, not a tune, by the user, and kept as
// measured (2026-11-29). The shimmer already sounds as the take starts (the take before it rings
// on): its onset is unconfirmed, and here it starts with the take. Chosen: each note's dying away,
// half its length, as the other take's.
const ANALYSIS_COMPLETE_HOPS = compound(
	LEVEL.complete * from_decibels(2.7),
	[0, 0.24, partials(520, 260, [13_840, 1])],
	[10, 1, partials(90, 45, [7608, 1])],
	[100, 0.29, partials(60, 30, [7880, 1])],
	[260, 0.69, partials(50, 25, [7644, 1], [7372, 0.58])],
	[320, 0.29, partials(40, 20, [7933, 1])],
	[400, 0.52, partials(40, 20, [7645, 1], [7378, 0.58])],
	[460, 0.42, partials(30, 15, [7650, 1], [7377, 0.51])],
	[580, 0.3, partials(30, 15, [7950, 1])],
	[680, 0.14, partials(30, 15, [7858, 1])],
)

// The RECONSTRUCT prompt (223.78 s; the same at 351.13): a 6638 Hz ping over 4288 and 3327 Hz, a
// chirp 10.2 → 10.4 kHz, then 4340 / 3760 / 9790 Hz held half a second under a glissando rising
// 4.56 → 5.79 kHz. The source plays several parallel glissandi and a weak 6550 Hz line: their count,
// spacing and strengths were not measured, so one glissando sounds, at the level of the weakest
// measured line, and the 6550 Hz line is left out.
const RECONSTRUCT_PROMPT = compound(
	LEVEL.prompt,
	[0, 1, partials(80, 40, [6638, 1], [4288, 0.28], [3327, 0.14])],
	[0, 0.45, glide(10_200, 10_425, 60)],
	[80, 0.32, partials(500, 250, [4340, 1], [3760, 0.63], [9790, 0.71])],
	[170, 0.14, glide(4560, 5790, 170)],
)

// The boom's envelope: up quickly, held to its half, dying over the rest.
function boom_gain(share: number): number {
	if (share < 0.06) return share / 0.06

	return share < 0.5 ? 1 : (1 - share) / 0.5
}

// Scan enter (214.18 s): a 54 Hz boom held and dying, the noise floor opening, and three sparkles.
// Chosen: the boom's level beside the sparkles (it shares its band with the music) and the noise's
// level.
const SCAN_ENTER = compound(
	LEVEL.scan_enter,
	[
		0,
		1,
		shaped(
			700,
			[
				[54, 1],
				[194, 0.1],
				[301, 0.1],
				[161, 0.1],
			],
			boom_gain,
		),
	],
	[20, 0.1, { peak: 1, layers: [[hiss(1000, 600, 11)]] }],
	[0, 1, swell(130, ...CHORD)],
	[160, 1, swell(90, ...CHORD)],
	[280, 1, swell(240, ...CHORD)],
)

// Stamp text (307.27 s; 282.71 s alike): 8493 Hz then 8820 Hz over the letters' clicks, their
// spacing closing, and noise at the end. Chosen: the clicks' and the noise's levels.
const STAMP_CLICKS = [88, 160, 216, 261, 330, 411]
const STAMP_TEXT = compound(
	LEVEL.stamp,
	[0, 1, partials(140, 70, [8493, 1])],
	[150, 0.6, partials(110, 55, [8820, 1])],
	...STAMP_CLICKS.map((at_ms) => [at_ms, 0.5, CLICK] as const),
	[430, 0.3, { peak: 1, layers: [[hiss(150, 90, 13)]] }],
)

// Recon found (232.01 s; the same at 368.85): two clicks, a short noise between, and
// 2864 Hz dying away. The low partials (43 / 161 / 291 / 334 Hz) overlap the music and are
// not in this sound: where built they are a sound of their own (`RECON_FOUND_LOW`). Chosen: the
// noise's length and level.
const RECON_FOUND = compound(
	LEVEL.found,
	[0, 0.8, CLICK],
	[60, 0.2, { peak: 1, layers: [[hiss(120, 60, 17)]] }],
	[200, 1, CLICK],
	[290, 0.16, partials(400, 170, [2864, 1])],
)

// Padlock open (283.29 s; the same shape at 222.98, 232.9, 350.2, 369.55): a click, 11.4 kHz
// rising a little over 7380 Hz, a chirp 4.9 → 7.0 kHz, 7.6 kHz, then
// 13.4–13.8 kHz. Chosen: the click's, the chirp's and the last line's levels.
const PADLOCK_OPEN = compound(
	LEVEL.padlock,
	[0, 0.5, CLICK],
	[0, 1, glide(11_380, 11_531, 60)],
	[0, 0.34, partials(60, 30, [7380, 1])],
	[70, 0.4, glide(4929, 6970, 110)],
	[210, 0.48, partials(140, 70, [7600, 1])],
	[350, 0.3, glide(13_400, 13_800, 250)],
)

// Recon exit (236.56 s and 371.77 s): 14127 Hz, a stepped descent, then two
// dots. Chosen: the steps' level but the last, and the dots' moments.
const EXIT_HZ = [9586, 8951, 8311, 7671, 7032, 6238, 5435, 4241]
const RECON_EXIT = compound(
	LEVEL.exit,
	[0, 1, partials(90, 45, [14_127, 1])],
	...EXIT_HZ.map((hz, index) => [40 + index * 25, 0.28, partials(25, 12, [hz, 1])] as const),
	[300, 0.7, partials(45, 22, [9633, 1])],
	[360, 0.7, partials(60, 30, [8752, 1])],
)

// A gain through `points` (share, gain), straight between them.
function through(points: ReadonlyArray<readonly [number, number]>): (share: number) => number {
	return (share) => {
		const next = points.findIndex(([at]) => at >= share)
		const [to_at, to_gain] = points[Math.max(next, 0)] ?? [1, 0]
		const [from_at, from_gain] = points[next - 1] ?? [0, 0]

		return from_gain + ((to_gain - from_gain) * (share - from_at)) / (to_at - from_at || 1)
	}
}

// Recon found's low end (232.01 s; the same at 368.85), as measured (the user's decision,
// 2026-11-29): a thump of 44, 157, 291 and 335 Hz under the clicks — up with the first click, a dip,
// at its loudest 0.28 s in, held to half a second, a last swell and gone by 0.9 s (a window a
// tenth of a second long on the 232.01 s take; the 368.85 s take, at 0.2 s steps, has the same shape). Its strongest
// partial lies 4.7 dB under the scan mode's boom's (the same video, 138.72 s), and 26 dB over its
// own 2864 Hz line. It shares its band with the scene's music — how much of it is the music's is
// unconfirmed. The user judged it a sound effect, kept as measured (2026-11-29). Chosen: one
// envelope for the four partials, the 44 Hz one's; 335 Hz's strength, taken beside 291 Hz's on a
// 0.37 s window.
const RECON_FOUND_LOW = compound(ROW_TOP * from_decibels(-4.7), [
	0,
	1,
	shaped(
		900,
		[
			[44, 1],
			[157, 0.54],
			[291, 0.35],
			[335, 0.2],
		],
		through([
			[0.09, 0.4],
			[0.13, 0.15],
			[0.27, 0.44],
			[0.31, 1],
			[0.4, 0.35],
			[0.58, 0.5],
			[0.67, 0.2],
			[0.84, 0.56],
			[0.98, 0.09],
			[1, 0],
		]),
	),
])

// The scan mode's low partials (video GHgSKxaCq1Q, 399.40 s and 532.30 s): 86–108 Hz the strongest.
const MODE_BOOM = [
	[86, 1],
	[108, 1],
	[129, 0.83],
	[280, 0.62],
	[538, 0.43],
] as const

// Scan mode entered (video GHgSKxaCq1Q, 399.40 s and 532.30 s; JASyd9kQqnM, 138.63 s): a broadband
// click a fiftieth of a second in, some 35 dB under the boom, and the boom — a first peak, a dip, a
// second a fifth of a second later some 4 dB under it, gone by six tenths. Round it (532.329 s): a
// short pip of 161, 420, 1583 and 2078 Hz a twentieth of a second before the boom, some 18 dB under
// it, and a hiss swelling after the entry and gone by 1.3 s, 28 dB under the boom. The track starts
// with the event, so the pip sounds as the boom starts — a twentieth late. Chosen: the pip's length
// and its partials' strengths (equal), and the hiss's curve; the hiss is white, its measured band
// (2 to 8 kHz) not kept.
const MODE_ENTER = compound(
	ROW_TOP,
	[20, 0.02, CLICK],
	[0, 0.126, partials(40, 20, [161, 1], [420, 1], [1583, 1], [2078, 1])],
	[50, 0.04, { peak: 1, layers: [[hiss(1250, 800, 19)]] }],
	[
		0,
		1,
		shaped(
			600,
			MODE_BOOM,
			through([
				[0.083, 1],
				[0.25, 0.2],
				[0.417, 0.63],
				[1, 0],
			]),
		),
	],
)

// Scan mode left (video GHgSKxaCq1Q, 405.00 s): the 86 Hz boom from a tenth of a second on, rising
// to its peak at 0.35 s and cut by 0.45 s, as loud as the entry's.
const MODE_EXIT = compound(ROW_TOP, [
	100,
	1,
	shaped(
		350,
		[[86, 1]],
		through([
			[0.15, 0.7],
			[0.71, 1],
			[1, 0],
		]),
	),
])

const run_board_sound_palettes_rk800_scan = {
	MODE_ENTER,
	MODE_EXIT,
	ANALYSIS_COMPLETE,
	ANALYSIS_COMPLETE_HOPS,
	GAUGE_STEPS,
	PADLOCK_OPEN,
	RECON_EXIT,
	RECON_FOUND,
	RECON_FOUND_LOW,
	RECONSTRUCT_PROMPT,
	RETICLE_LAND,
	SCAN_ENTER,
	STAMP_TEXT,
	through,
}

export { run_board_sound_palettes_rk800_scan }
