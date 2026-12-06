// The shutdown's frames before the collapse (YouTube cmmbBo8RYoE, the red shot from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160), one entry a film frame from the shot's first, each read on the
// 1080p section frame by frame: its class (hatch, roll with a black bar, roll, shear or clean) from the
// frames themselves, and its numbers measured against a clean frame of the shot.
// - `roll`: how far the picture is rolled down, a share of its height (the rows' profile matched
//   round against the clean frame's; negative up).
// - `bar`: the black bar's height on the roll's seam, a share of the picture's height.
// - `shift`: each sixth of the picture's height, top first, moved sideways, a share of its width
//   (positive right), where that sixth matched the clean frame's; a sixth not named did not move.
// - `hatch`: the hatch over the picture, the HUD ghosting back through it.
// A frame past the table, to the collapse, is clean.

// The sixths of the picture's height, top first.
const SIXTHS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] as const

type Sixth = (typeof SIXTHS)[number]

interface Look {
	roll?: number
	bar?: number
	shift?: Partial<Record<Sixth, number>>
	hatch?: boolean
}

const CLEAN: Look = {}
const HATCH: Look = { hatch: true }

const FRAMES: ReadonlyArray<Look> = [
	{ roll: 0.22, shift: { fourth: 0.115, sixth: -0.029 } },
	{ roll: 0.25, bar: 0.21, shift: { fourth: -0.002, sixth: -0.029 } },
	HATCH,
	HATCH,
	HATCH,
	// A shear no sixth of the picture shows apart from the clean frame.
	CLEAN,
	{ shift: { first: 0.006, sixth: 0.002 } },
	{
		shift: {
			first: -0.002,
			second: -0.012,
			third: -0.021,
			fourth: -0.008,
			fifth: -0.002,
			sixth: 0.006,
		},
	},
	{ shift: { first: 0.004, second: 0.015 } },
	{ shift: { first: -0.015, third: -0.006 } },
	HATCH,
	HATCH,
	HATCH,
	{ roll: 0.21, bar: 0.19, shift: { first: 0.017, fourth: 0.002, fifth: 0.002 } },
	{ roll: 0.24, bar: 0.03, shift: { fifth: 0.002 } },
	{ roll: 0.24 },
	{ roll: 0.23, shift: { second: 0.019, fourth: 0.015, fifth: 0.002, sixth: -0.002 } },
	{ roll: 0.36, shift: { first: 0.192, sixth: 0.002 } },
	{ roll: -0.43, shift: { first: -0.163, sixth: -0.092 } },
	CLEAN,
	{ shift: { first: -0.006, second: -0.004, third: -0.004, fourth: -0.002 } },
	{ roll: -0.41 },
	{ roll: -0.34, shift: { first: -0.033, third: 0.012, fourth: 0.002 } },
	{ roll: -0.34 },
	{ roll: -0.22 },
	CLEAN,
	CLEAN,
	CLEAN,
	CLEAN,
	CLEAN,
	CLEAN,
	HATCH,
	HATCH,
	{ roll: -0.41, hatch: true },
	{ roll: 0.48, bar: 0.03 },
	{ roll: 0.16, bar: 0.21, shift: { first: -0.41, second: -0.304 } },
	{ roll: 0.32, shift: { first: -0.015 } },
	{ roll: -0.35, bar: 0.16, shift: { sixth: 0.027 } },
	{ roll: -0.05, bar: 0.1, hatch: true },
	HATCH,
	HATCH,
	HATCH,
	HATCH,
	HATCH,
	HATCH,
	HATCH,
	HATCH,
]

// The look of the shot's frame `frame`, counted from its first.
function look_of(frame: number): Look {
	return FRAMES[frame] ?? CLEAN
}

// How far the sixth of the picture holding row `y` of `rows` moved sideways at `look`.
function shift_at(look: Look, y: number, rows: number): number {
	const sixth = SIXTHS[Math.floor((y * SIXTHS.length) / Math.max(1, rows))]

	return sixth === undefined ? 0 : (look.shift?.[sixth] ?? 0)
}

const run_board_theme_skynet_ending_frames = { FRAMES, look_of, shift_at }

export { run_board_theme_skynet_ending_frames, type Look }
