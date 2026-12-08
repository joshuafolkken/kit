import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Lettering, Span } from './run-board-theme-codec-over-title'

// The game over's title built from lines flying in (l-IY1zkMbXM 74.00-75.80 s): each line of each
// letter is a streak, a bright head with a fading tail, that shoots in from off one side of the grid
// along its row and leaves the letter's outline behind its head; the tail runs on into the letter and
// is gone. Letters set off a beat apart left to right, a letter's lines a shorter beat apart top to
// bottom, alternate rows from alternate sides, so several fly at once; the side's darker streaks
// follow the face's.

const { mixed, set_cell } = run_board_theme_host_grid

// The build's colors (rgb): the face's streak and outline, the side's streak and fill.
interface Colors {
	stroke: string
	face: string
	side_stroke: string
	side: string
}

// The title on `grid` at `at`, built as far as `time` (ticks), `ink` styling a color at that moment.
interface Build {
	grid: Grid
	at: Point
	title: Lettering
	time: number
	ink: (color: string) => string
	colors: Colors
}

// A layer's lines, its streaks' head and settled colors, and how long after the face's they start.
interface Layer {
	lines: ReadonlyArray<string>
	head: string
	settled: string
	delay: number
}

// One streak: the row it flies along, the letter's cells it builds there, which side it comes from
// and the moment it sets off.
interface Flight {
	row: number
	span: Span
	is_from_left: boolean
	start: number
}

// A streak on its way: the cell before its first, its step, and its distance to its letter's far end.
interface Streak {
	build: Build
	layer: Layer
	flight: Flight
	origin: number
	step: number
	reach: number
}

// The build's moments, in ticks: the first streak's start, the beat between two letters and between
// two lines of one letter, a streak's flight from its side to past its letter, and the side's lag.
const BUILD = { start: 6, letter: 2, line: 0.5, flight: 8, side: 8 }
// The cells of a streak's tail behind its head, the letter's ink cooling from the head's along it.
const TAIL = 12
const STREAK = '━'
const BLANK = ' '
const FADED = '0;0;0'
const SIDES = 2

function flights_of(title: Lettering, delay: number): ReadonlyArray<Flight> {
	return title.spans.flatMap((spans, row) =>
		spans.map((span, letter) => ({
			row,
			span,
			is_from_left: (row + letter) % SIDES === 0,
			start: BUILD.start + delay + letter * BUILD.letter + row * BUILD.line,
		})),
	)
}

// A streak's way: in from off the grid's left edge to its letter's last cell, or from off the right
// edge to its first.
function streak_of(build: Build, layer: Layer, flight: Flight): Streak {
	const [first, past] = flight.span
	const base = { build, layer, flight }

	if (flight.is_from_left) return { ...base, origin: -1, step: 1, reach: build.at.x + past }

	const grid_w = build.grid[0]?.length ?? 0

	return { ...base, origin: grid_w, step: -1, reach: grid_w - build.at.x - first }
}

// The letter's line at grid cell `x` on the streak's row, blank off its letter.
function letter_at(streak: Streak, x: number): string {
	const at = x - streak.build.at.x
	const [first, past] = streak.flight.span
	const ch = streak.layer.lines[streak.flight.row]?.[at] ?? BLANK

	return at >= first && at < past ? ch : BLANK
}

// Whether the tail shows at `at`: within its length behind the head, where nothing is drawn yet.
function is_tail_on(build: Build, at: Point, behind: number): boolean {
	return behind < TAIL && build.grid[at.y]?.[at.x]?.[0] === BLANK
}

// The cell `distance` along the streak's way, `behind` its head: the letter's line, its ink cooling
// from the head's, or the streak's own line while the tail is on it, passing behind what is drawn.
function paint(streak: Streak, distance: number, behind: number): void {
	const { build, layer, flight } = streak
	const at = { y: build.at.y + flight.row, x: streak.origin + streak.step * distance }
	const ch = letter_at(streak, at.x)
	const cool = Math.min(1, behind / TAIL)

	if (ch !== BLANK) {
		set_cell(build.grid, at, [ch, build.ink(mixed(layer.head, layer.settled, cool))])
	} else if (is_tail_on(build, at, behind)) {
		set_cell(build.grid, at, [STREAK, build.ink(mixed(layer.head, FADED, cool))])
	}
}

// The streak at the build's moment: its head flown on past its letter by its tail, so the tail runs
// into the letter, everything behind the head up to the letter's far end drawn.
function fly(streak: Streak): void {
	const share = Math.min(1, (streak.build.time - streak.flight.start) / BUILD.flight)
	const head = share * (streak.reach + TAIL)
	const last = Math.min(Math.floor(head), streak.reach)

	for (let distance = 1; distance <= last; distance += 1) paint(streak, distance, head - distance)
}

function layer_built(build: Build, layer: Layer): void {
	for (const flight of flights_of(build.title, layer.delay)) fly(streak_of(build, layer, flight))
}

// The title as far as its streaks have built it: the side first, the face over it.
function title_built(build: Build): void {
	const { title, colors } = build

	layer_built(build, {
		lines: title.side,
		head: colors.side_stroke,
		settled: colors.side,
		delay: BUILD.side,
	})
	layer_built(build, { lines: title.face, head: colors.stroke, settled: colors.face, delay: 0 })
}

const run_board_theme_codec_over_build = { BUILD, title_built }

export { run_board_theme_codec_over_build }
export type { Build, Colors }
