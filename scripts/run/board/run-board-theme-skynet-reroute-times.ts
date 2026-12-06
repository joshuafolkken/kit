// The reboot with the circuit panel (`run-board-theme-skynet-reroute.ts`) on the film's own clock:
// ms from the cut, read frame by frame on the 1080p section of YouTube D8kezWRetKA at 60 fps (film time
// = video time − 7.00), each moment the first frame that shows it. The film's own frames are slower
// than the video's, so letters and the route arrive in groups, one group a film frame.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a timetable is its numbers: ms from the cut */

// A stretch from `[0]` (in) to `[1]` (out); a step: from `[0]` on, the value `[1]`.
type Stretch = readonly [number, number]
type Step = readonly [number, number]

const FILM = {
	// The square waiting where REROUTE's first letter will stand blinks from the vision's start to the
	// panel, read on every 60 fps frame at its place: lit in these stretches only, an irregular blink —
	// on 2-8 frames, off 2-18 — that shows over the glitch frames too (1.55-1.63 on the smears).
	waiting: [
		[467, 583],
		[633, 667],
		[750, 833],
		[1067, 1200],
		[1233, 1333],
		[1550, 1633],
		[1933, 2050],
	] as ReadonlyArray<Stretch>,
	// The panel: grows and fades in (2.10, opaque from 2.15), the circuit on it (2.183).
	panel: { from: 2100, whole: 2150, circuit: 2183 },
	first: {
		// REROUTE's letters showing: R, E R, O, U, T, E — whole at 2.433, its square one gap after.
		letters: [
			[2217, 1],
			[2267, 3],
			[2283, 4],
			[2367, 5],
			[2383, 6],
			[2433, 7],
		] as ReadonlyArray<Step>,
		// The square waits at REROUTE's first letter from the panel on, goes as R types, leads the letters,
		// goes as the last two arrive, then stands after the word, off twice in the hold.
		cursor_off: [
			[2183, 2250],
			[2383, 2433],
			[2533, 2600],
			[2867, 2983],
		] as ReadonlyArray<Stretch>,
	},
	second: {
		// ALTERNATE POWER replaces REROUTE (3.017): A L, T E R, N A T E ␣ P, O W E, R — whole at 3.40.
		at: 3017,
		letters: [
			[3067, 2],
			[3100, 5],
			[3267, 11],
			[3350, 14],
			[3400, 15],
		] as ReadonlyArray<Step>,
		// Its text off nine times once whole, its square steady.
		text_off: [
			[3508, 3588],
			[3716, 3800],
			[3942, 4010],
			[4133, 4225],
			[4358, 4442],
			[4554, 4645],
			[4825, 4892],
			[5025, 5108],
			[5242, 5317],
		] as ReadonlyArray<Stretch>,
	},
	// The picture torn: in REROUTE's hold, as REROUTE is replaced, as ALTERNATE POWER types.
	tears: [
		[2733, 2783],
		[2983, 3067],
		[3183, 3267],
	] as ReadonlyArray<Stretch>,
	// The white pads: the first on at `on`, one more each `every`; each gone at `off` plus its turn's
	// `every`s.
	pads: { on: 2300, off: 2600, every: 50, count: 7 },
	// The route's reach as a share of the panel's width, left to right: the label box and S1, S2, S3
	// down, S4 and S5 up to under the node; the node's outline white at 3.40.
	route: [
		[3183, 0.19],
		[3233, 0.25],
		[3267, 0.31],
		[3300, 0.4],
		[3317, 0.44],
		[3333, 0.47],
		[3350, 0.56],
	] as ReadonlyArray<Step>,
	node: 3400,
	// The route and the node brighten further: the route back to whole and the node's inside near white.
	bright: 3483,
	cut: 5500,
}

// Rows moved by these cells in turn on a torn frame (values ours).
const TEAR_SHIFT: ReadonlyArray<number> = [0, 5, -3, 8, 0, -6, 2, -9, 4, 0]

// The value of the last step begun by `ms`; 0 before the first.
function step_value(steps: ReadonlyArray<Step>, ms: number): number {
	return steps.findLast(([from]) => from <= ms)?.[1] ?? 0
}

function is_within(stretches: ReadonlyArray<Stretch>, ms: number): boolean {
	return stretches.some(([from, to]) => ms >= from && ms < to)
}

function pad_moments(): Array<number> {
	const { count, every, off, on } = FILM.pads

	return Array.from({ length: count }, (_, turn) => [on + turn * every, off + turn * every]).flat()
}

// Every moment the picture changes on from the waiting square on, in order.
const MOMENTS: ReadonlyArray<number> = [
	...Object.values(FILM.panel),
	...[FILM.first.letters, FILM.second.letters, FILM.route].flat().map(([from]) => from),
	...[FILM.waiting, FILM.first.cursor_off, FILM.second.text_off, FILM.tears].flatMap((list) =>
		list.flat(),
	),
	...pad_moments(),
	FILM.second.at,
	FILM.node,
	FILM.bright,
].toSorted((left, right) => left - right)

// The first moment after `ms`; Infinity past the last.
function next_moment(ms: number): number {
	return MOMENTS.find((moment) => moment > ms) ?? Infinity
}

const run_board_theme_skynet_reroute_times = {
	FILM,
	TEAR_SHIFT,
	is_within,
	next_moment,
	step_value,
}

export { run_board_theme_skynet_reroute_times }
