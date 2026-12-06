// The ENDING's film time table — T2's shutdown, the T-800's vision switching off (YouTube
// cmmbBo8RYoE from 160.27 s, the red shot's first frame; https://youtu.be/cmmbBo8RYoE?t=160), in ms from
// that frame, read frame by frame on the 1080p section at 29.97 fps (HxODvGNhMQA agrees) and its sound
// on the same upload's track. The picture (`run-board-theme-skynet-ending.ts`) and the sound
// (`run-board-sound-skynet-ending-cues.ts`) both read it, so each sound lands on its picture action.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a timetable is its numbers: ms from the shot */

// One film frame at 29.97 fps.
const FRAME_MS = 1001 / 30

// A span of the shot: from, to (ms).
type Span = readonly [from: number, to: number]

const SHOT = {
	// The HUD rolls, shears and jitters; the vertical-roll frames with black bars inside it.
	rolls: [30, 900] as Span,
	roll_bars: [
		[40, 75],
		[440, 475],
		[1170, 1270],
	] as ReadonlyArray<Span>,
	// Chevron (herringbone) hatch over the picture, the HUD ghosting back through it.
	hatches: [
		[70, 100],
		[330, 400],
		[1030, 1530],
	] as ReadonlyArray<Span>,
	// The top edge's first drop (the last whole frame starts 1.77 s); the band's steps follow one a
	// frame to the line.
	collapse: 1801,
	line: 2035,
	// The line's right end moves first, two frames, then both ends close to the dot.
	shrink: 2500,
	both_close: 2567,
	dot: 2840,
	black: 3940,
	// The black held before the board leaves: the shared tube's (`TUBE.hold`, 20 ticks); the film cuts
	// away on black.
	end: 4940,
}

// The band's top and bottom as shares of the picture's height, one a frame from `SHOT.collapse` (px of
// the 796-row picture: 249-939 held two frames, 311-864, 367-795, 370-789, 528-668, 545-629).
const COLLAPSE: ReadonlyArray<Span> = [
	[0.133, 1],
	[0.133, 1],
	[0.211, 0.906],
	[0.281, 0.819],
	[0.285, 0.812],
	[0.484, 0.66],
	[0.505, 0.611],
]
// From the step the band is this thin, the board's text in it turns dark red.
const THIN_BAND = 0.2

// The line's and the dot's place, shares of the picture: its centre row, the dot's column.
const PLACE = { row: 0.56, dot: 0.492 }
// The line's right end after its two frames alone (7.3% of the width a frame).
const RIGHT_FIRST = 0.854
// The line's brightness frame by frame, stepping ~7% without a break (read 0.93-1).
const LINE_STEPS: ReadonlyArray<number> = [1, 0.93, 0.97, 0.93, 1, 0.95]

// The dot's width as a share of the picture's (44, 36, 29, 16, 4 px of 1920), ms from `SHOT.dot`.
const DOT_WIDTH: ReadonlyArray<readonly [ms: number, share: number]> = [
	[0, 0.0229],
	[230, 0.0188],
	[570, 0.0151],
	[870, 0.0083],
	[1030, 0.0021],
	[1100, 0],
]
// Its brightness holds to `DOT_FADE_FROM` after `SHOT.dot`, then a frame at a time (183, 184, 155, 145, 131, 113, 111, 56 of 183).
const DOT_FADE_FROM = 830
const DOT_FADE: ReadonlyArray<number> = [1, 1, 0.85, 0.79, 0.72, 0.62, 0.61, 0.31]

// The sounds' film instants (the same upload's track, which starts with its picture at 160.00 s): four
// noise bursts in the roll and on the bars and hatch, the Λ rising with the collapse to its top
// mid-squeeze, the click with the line at half its length.
const SOUND_AT = {
	bursts: [180, 405, 1125, 1405],
	lambda: 1745,
	click: 2665,
}

function within(spans: ReadonlyArray<Span>, ms: number): boolean {
	return spans.some(([from, to]) => ms >= from && ms < to)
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
	LINE_STEPS,
	PLACE,
	RIGHT_FIRST,
	SHOT,
	SOUND_AT,
	THIN_BAND,
	frame_start,
	within,
}

export { run_board_theme_skynet_ending_times, type Span }
