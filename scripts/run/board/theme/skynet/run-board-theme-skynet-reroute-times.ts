// The reboot with the circuit panel (`run-board-theme-skynet-reroute.ts`) on the film's own clock:
// ms from the cut, read frame by frame on the 1080p section of YouTube D8kezWRetKA at 60 fps (film time
// = video time − 7.00), each moment the first frame that shows it. The film's own frames are slower
// than the video's, so letters and the route arrive in groups, one group a film frame.

// A stretch from `from` (in) to `to` (out); a step: from `at` on, the value `value`.
interface Stretch {
	from: number
	to: number
}

interface Step {
	at: number
	value: number
}

const FILM = {
	// The square waiting where REROUTE's first letter will stand blinks from the vision's start to the
	// panel, read on every 60 fps frame at its place: lit in these stretches only, an irregular blink —
	// on 2-8 frames, off 2-18 — that shows over the glitch frames too (1.55-1.63 on the smears).
	waiting: [
		{ from: 467, to: 583 },
		{ from: 633, to: 667 },
		{ from: 750, to: 833 },
		{ from: 1067, to: 1200 },
		{ from: 1233, to: 1333 },
		{ from: 1550, to: 1633 },
		{ from: 1933, to: 2050 },
	] as ReadonlyArray<Stretch>,
	// The panel: grows and fades in (2.10, opaque from 2.15), the circuit on it (2.183).
	panel: { from: 2100, whole: 2150, circuit: 2183 },
	first: {
		// REROUTE's letters showing: R, E R, O, U, T, E — whole at 2.433, its square one gap after.
		letters: [
			{ at: 2217, value: 1 },
			{ at: 2267, value: 3 },
			{ at: 2283, value: 4 },
			{ at: 2367, value: 5 },
			{ at: 2383, value: 6 },
			{ at: 2433, value: 7 },
		] as ReadonlyArray<Step>,
		// The square waits at REROUTE's first letter from the panel on, goes as R types, leads the letters,
		// goes as the last two arrive, then stands after the word, off twice in the hold.
		cursor_off: [
			{ from: 2183, to: 2250 },
			{ from: 2383, to: 2433 },
			{ from: 2533, to: 2600 },
			{ from: 2867, to: 2983 },
		] as ReadonlyArray<Stretch>,
	},
	second: {
		// ALTERNATE POWER replaces REROUTE (3.017): A L, T E R, N A T E ␣ P, O W E, R — whole at 3.40.
		at: 3017,
		letters: [
			{ at: 3067, value: 2 },
			{ at: 3100, value: 5 },
			{ at: 3267, value: 11 },
			{ at: 3350, value: 14 },
			{ at: 3400, value: 15 },
		] as ReadonlyArray<Step>,
		// Its text off nine times once whole, its square steady.
		text_off: [
			{ from: 3508, to: 3588 },
			{ from: 3716, to: 3800 },
			{ from: 3942, to: 4010 },
			{ from: 4133, to: 4225 },
			{ from: 4358, to: 4442 },
			{ from: 4554, to: 4645 },
			{ from: 4825, to: 4892 },
			{ from: 5025, to: 5108 },
			{ from: 5242, to: 5317 },
		] as ReadonlyArray<Stretch>,
	},
	// The picture torn: in REROUTE's hold, as REROUTE is replaced, as ALTERNATE POWER types.
	tears: [
		{ from: 2733, to: 2783 },
		{ from: 2983, to: 3067 },
		{ from: 3183, to: 3267 },
	] as ReadonlyArray<Stretch>,
	// The white pads: the first on at `on`, one more each `every`; each gone at `off` plus its turn's
	// `every`s.
	pads: { on: 2300, off: 2600, every: 50, count: 7 },
	// The route's reach as a share of the panel's width, left to right: the label box and S1, S2, S3
	// down, S4 and S5 up to under the node; the node's outline white at 3.40.
	route: [
		{ at: 3183, value: 0.19 },
		{ at: 3233, value: 0.25 },
		{ at: 3267, value: 0.31 },
		{ at: 3300, value: 0.4 },
		{ at: 3317, value: 0.44 },
		{ at: 3333, value: 0.47 },
		{ at: 3350, value: 0.56 },
	] as ReadonlyArray<Step>,
	node: 3400,
	// The route and the node brighten further: the route back to whole and the node's inside near white.
	bright: 3483,
	cut: 5500,
}

// Rows moved by these cells in turn on a torn frame (values ours).
const TEAR_SHIFT: ReadonlyArray<{ cells: number }> = [
	{ cells: 0 },
	{ cells: 5 },
	{ cells: -3 },
	{ cells: 8 },
	{ cells: 0 },
	{ cells: -6 },
	{ cells: 2 },
	{ cells: -9 },
	{ cells: 4 },
	{ cells: 0 },
]

// The value of the last step begun by `ms`; 0 before the first.
function step_value(steps: ReadonlyArray<Step>, ms: number): number {
	return steps.findLast(({ at }) => at <= ms)?.value ?? 0
}

function is_within(stretches: ReadonlyArray<Stretch>, ms: number): boolean {
	return stretches.some(({ from, to }) => ms >= from && ms < to)
}

// The cells row `y` moves by on a torn frame at `tick`.
function tear_shift(y: number, tick: number): number {
	return TEAR_SHIFT[(y + tick) % TEAR_SHIFT.length]?.cells ?? 0
}

function stretch_moments(stretches: ReadonlyArray<Stretch>): Array<number> {
	return stretches.flatMap(({ from, to }) => [from, to])
}

function pad_moments(): Array<number> {
	const { count, every, off, on } = FILM.pads

	return Array.from({ length: count }, (_, turn) => [on + turn * every, off + turn * every]).flat()
}

// Every moment the picture changes on from the waiting square on, in order.
const MOMENTS: ReadonlyArray<number> = [
	...Object.values(FILM.panel),
	...[FILM.first.letters, FILM.second.letters, FILM.route].flat().map(({ at }) => at),
	...[FILM.waiting, FILM.first.cursor_off, FILM.second.text_off, FILM.tears].flatMap((list) =>
		stretch_moments(list),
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
	is_within,
	next_moment,
	step_value,
	tear_shift,
}

export { run_board_theme_skynet_reroute_times }
