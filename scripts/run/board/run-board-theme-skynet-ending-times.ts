// The ENDING's film time table — T2's shutdown, the T-800's vision switching off (YouTube
// cmmbBo8RYoE from 160.27 s, the red shot's first frame; https://youtu.be/cmmbBo8RYoE?t=160), in ms from
// that frame, read frame by frame on the 1080p section at 29.97 fps (HxODvGNhMQA agrees) and its sound
// on the same upload's track. The picture (`run-board-theme-skynet-ending.ts`) and the sound
// (`run-board-sound-skynet-ending-cues.ts`) both read it, so each sound lands on its picture action.

// One film frame at 29.97 fps: `ms` for every `frames` frames.
const FILM_RATE = { ms: 1001, frames: 30 }
const FRAME_MS = FILM_RATE.ms / FILM_RATE.frames

// The band's top and bottom, shares of the picture's height.
interface Band {
	top: number
	bottom: number
}

// From film frame `frame` on, the line's ends as shares of the width.
interface Ends {
	frame: number
	left: number
	right: number
}

// A point of a table read by straight lines between its points: at `ms`, the value `value`.
interface Point {
	ms: number
	value: number
}

// The HUD's frames before the collapse (each frame's roll, bars, shear and hatch, from the shot's
// first frame): `run-board-theme-skynet-ending-frames.ts`.
const SHOT = {
	// The top edge's first drop (the last whole frame starts 1.77 s); the band's steps follow one a
	// frame to the line.
	collapse: 1801,
	line: 2035,
	dot: 2840,
	black: 3940,
	// The black held before the board leaves: the shared tube's (`TUBE.hold`, 20 ticks); the film cuts
	// away on black.
	end: 4940,
}

// The band's top and bottom as shares of the picture's height, one a frame from `SHOT.collapse` (px of
// the 796-row picture: 249-939 held two frames, 311-864, 367-795, 370-789, 528-668, 545-629).
const COLLAPSE: ReadonlyArray<Band> = [
	{ top: 0.133, bottom: 1 },
	{ top: 0.133, bottom: 1 },
	{ top: 0.211, bottom: 0.906 },
	{ top: 0.281, bottom: 0.819 },
	{ top: 0.285, bottom: 0.812 },
	{ top: 0.484, bottom: 0.66 },
	{ top: 0.505, bottom: 0.611 },
]
// From the step the band is this thin, the board's text in it turns dark red.
const THIN_BAND = 0.2

// The line's and the dot's place, shares of the picture: its centre row, the dot's column.
const PLACE = { row: 0.56, dot: 0.492 }
// The line's ends frame by frame as it shrinks, shares of the width from the shot's frame `frame` on
// (read on every frame where the line's own brightness passes 0.3 of its middle's): whole to frame
// 77, then both ends in at once, ~7.3% a side a frame (the right a little more on the first), one
// frame held; the dot from frame 85 (`SHOT.dot`).
const LINE_ENDS: ReadonlyArray<Ends> = [
	{ frame: 0, left: 0, right: 1 },
	{ frame: 78, left: 0.046, right: 0.941 },
	{ frame: 79, left: 0.119, right: 0.866 },
	{ frame: 80, left: 0.192, right: 0.791 },
	{ frame: 81, left: 0.195, right: 0.789 },
	{ frame: 82, left: 0.27, right: 0.715 },
	{ frame: 83, left: 0.343, right: 0.64 },
	{ frame: 84, left: 0.417, right: 0.567 },
]
// The line's brightness frame by frame, stepping ~7% without a break (read 0.93-1).
const LINE_STEPS: ReadonlyArray<{ level: number }> = [
	{ level: 1 },
	{ level: 0.93 },
	{ level: 0.97 },
	{ level: 0.93 },
	{ level: 1 },
	{ level: 0.95 },
]

// The dot's width as a share of the picture's (44, 36, 29, 16, 4 px of 1920), ms from `SHOT.dot`.
const DOT_WIDTH: ReadonlyArray<Point> = [
	{ ms: 0, value: 0.0229 },
	{ ms: 230, value: 0.0188 },
	{ ms: 570, value: 0.0151 },
	{ ms: 870, value: 0.0083 },
	{ ms: 1030, value: 0.0021 },
	{ ms: 1100, value: 0 },
]
// Its brightness holds to `DOT_FADE_FROM` after `SHOT.dot`, then a frame at a time (183, 184, 155,
// 145, 131, 113, 111, 56 of 183).
const DOT_FADE_FROM = 830
const DOT_FADE: ReadonlyArray<{ level: number }> = [
	{ level: 1 },
	{ level: 1 },
	{ level: 0.85 },
	{ level: 0.79 },
	{ level: 0.72 },
	{ level: 0.62 },
	{ level: 0.61 },
	{ level: 0.31 },
]

// The sounds' film instants (the same upload's track, which starts with its picture at 160.00 s): four
// noise bursts in the roll and on the bars and hatch, the Λ rising with the collapse to its top
// mid-squeeze, the click with the line at half its length.
const BURSTS = { roll: 180, bars: 405, hatch: 1125, late: 1405 }
const SOUND_AT = {
	bursts: Object.values(BURSTS),
	lambda: 1745,
	click: 2665,
}

// The film frame `ms` falls in, as its start.
function frame_start(ms: number): number {
	return Math.floor(ms / FRAME_MS) * FRAME_MS
}

const run_board_theme_skynet_ending_times = {
	COLLAPSE,
	DOT_FADE,
	DOT_FADE_FROM,
	DOT_WIDTH,
	FRAME_MS,
	LINE_ENDS,
	LINE_STEPS,
	PLACE,
	SHOT,
	SOUND_AT,
	THIN_BAND,
	frame_start,
}

export { run_board_theme_skynet_ending_times, type Point }
