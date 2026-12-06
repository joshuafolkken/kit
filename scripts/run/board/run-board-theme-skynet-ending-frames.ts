// The shutdown's frames before the collapse (YouTube cmmbBo8RYoE, the red shot from 160.27 s;
// https://youtu.be/cmmbBo8RYoE?t=160), one entry a film frame from the shot's first, each read on the
// 1080p section frame by frame: its class (hatch, roll with a black bar, roll, shear or clean) from the
// frames themselves, and its numbers measured against a clean frame of the shot.
// - `roll`: how far the picture is rolled down, a share of its height (the rows' profile matched
//   round against the clean frame's; negative up).
// - `bar`: the black bar's height on the roll's seam, a share of the picture's height.
// - `shift`: each sixth of the picture's height, top first, moved sideways, a share of its width
//   (positive right), where that sixth matched the clean frame's; 0 where it did not.
// - `hatch`: the hatch over the picture, the HUD ghosting back through it.
// A frame past the table, to the collapse, is clean.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a frame's look is its numbers */

interface Look {
	roll?: number
	bar?: number
	shift?: ReadonlyArray<number>
	hatch?: boolean
}

const CLEAN: Look = {}
const HATCH: Look = { hatch: true }

const FRAMES: ReadonlyArray<Look> = [
	{ roll: 0.22, shift: [0, 0, 0, 0.115, 0, -0.029] },
	{ roll: 0.25, bar: 0.21, shift: [0, 0, 0, -0.002, 0, -0.029] },
	HATCH,
	HATCH,
	HATCH,
	// A shear no sixth of the picture shows apart from the clean frame.
	CLEAN,
	{ shift: [0.006, 0, 0, 0, 0, 0.002] },
	{ shift: [-0.002, -0.012, -0.021, -0.008, -0.002, 0.006] },
	{ shift: [0.004, 0.015, 0, 0, 0, 0] },
	{ shift: [-0.015, 0, -0.006, 0, 0, 0] },
	HATCH,
	HATCH,
	HATCH,
	{ roll: 0.21, bar: 0.19, shift: [0.017, 0, 0, 0.002, 0.002, 0] },
	{ roll: 0.24, bar: 0.03, shift: [0, 0, 0, 0, 0.002, 0] },
	{ roll: 0.24 },
	{ roll: 0.23, shift: [0, 0.019, 0, 0.015, 0.002, -0.002] },
	{ roll: 0.36, shift: [0.192, 0, 0, 0, 0, 0.002] },
	{ roll: -0.43, shift: [-0.163, 0, 0, 0, 0, -0.092] },
	CLEAN,
	{ shift: [-0.006, -0.004, -0.004, -0.002, 0, 0] },
	{ roll: -0.41 },
	{ roll: -0.34, shift: [-0.033, 0, 0.012, 0.002, 0, 0] },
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
	{ roll: 0.16, bar: 0.21, shift: [-0.41, -0.304, 0, 0, 0, 0] },
	{ roll: 0.32, shift: [-0.015, 0, 0, 0, 0, 0] },
	{ roll: -0.35, bar: 0.16, shift: [0, 0, 0, 0, 0, 0.027] },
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

const run_board_theme_skynet_ending_frames = { look_of }

export { run_board_theme_skynet_ending_frames, type Look }
