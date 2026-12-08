import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import type { Grid, Point } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Lettering, Span } from './run-board-theme-codec-over-title'

// The game over's title built from lines flying in (l-IY1zkMbXM 74.00-75.80 s): each line of each
// letter is a streak, a bright head with a fading tail, that shoots in from off one side of the grid
// along its row and leaves the letter's outline behind its head; the tail runs on into the letter and
// is gone. The upright strokes come the same way from off the top or the bottom, down or up along
// the title's slant. Letters set off a beat apart left to right, a letter's lines a shorter beat
// apart, alternate rows and columns from alternate sides, so lines from all four sides fly at once;
// the side's darker streaks follow the face's.

const { code_points, mixed, set_cell } = run_board_theme_host_grid

type Pixel = readonly [number, number]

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

// One row streak: the row it flies along, the letter's cells it builds there, which side it comes
// from and the moment it sets off.
interface Flight {
	row: number
	span: Span
	is_from_left: boolean
	start: number
}

// One upright streak: the title's column (before the slant) it flies down or up along the slant, the
// rows `[first, past]` of that column's upright strokes, whether it comes from the top, and the
// moment it sets off.
interface Drop {
	column: number
	rows: Span
	is_from_top: boolean
	start: number
}

// A streak on its way: when it sets off, its distance to its letter's far end, the grid cell at a
// distance along its way, the letter's line it leaves at a cell (blank where none), its own line and
// its tail's length.
interface Streak {
	build: Build
	layer: Layer
	start: number
	reach: number
	cell: (distance: number) => Point
	letter: (at: Point) => string
	mark: string
	tail: number
}

// The build's moments, in ticks: the first streak's start, the beat between two letters and between
// two lines of one letter, a streak's flight from its side to past its letter, and the side's lag;
// a letter's upright streaks start `drop` after its first row streak.
const BUILD = { start: 6, letter: 2, line: 0.5, flight: 8, side: 8, drop: 1 }
// The cells of a streak's tail behind its head, the letter's ink cooling from the head's along it:
// a row streak's twice an upright one's, a row being about twice as tall as a cell is wide, so both
// look as long.
const TAIL = { row: 24, upright: 12 }
const STREAK = '━'
const UPRIGHT = '┃'
// The outline's upright stroke: built by the upright streaks, the row streaks build the rest.
const STROKE = '│'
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

function is_within(at: number, [first, past]: Span): boolean {
	return at >= first && at < past
}

// The letter's line at grid cell `x` on the row streak's row: blank off its letter and on an upright
// stroke.
function row_letter(build: Build, layer: Layer, flight: Flight, x: number): string {
	const at = x - build.at.x
	const ch = layer.lines[flight.row]?.[at] ?? BLANK

	return ch !== STROKE && is_within(at, flight.span) ? ch : BLANK
}

// A row streak's way: in from off the grid's left edge to its letter's last cell, or from off the
// right edge to its first.
function row_streak(build: Build, layer: Layer, flight: Flight): Streak {
	const [first, past] = flight.span
	const grid_w = build.grid[0]?.length ?? 0
	const [origin, step, reach] = flight.is_from_left
		? [-1, 1, build.at.x + past]
		: [grid_w, -1, grid_w - build.at.x - first]

	return {
		build,
		layer,
		start: flight.start,
		reach,
		cell: (distance) => ({ y: build.at.y + flight.row, x: origin + step * distance }),
		letter: (at) => row_letter(build, layer, flight, at.x),
		mark: STREAK,
		tail: TAIL.row,
	}
}

// The upright strokes on line `y`, each by its column before the slant moved it.
function strokes_on(title: Lettering, line: string, y: number): ReadonlyArray<Pixel> {
	return code_points(line).flatMap((ch, x) =>
		ch === STROKE ? [[x - title.lean(y), y] as const] : [],
	)
}

// Each column (before the slant) holding upright strokes, with the rows `[first, past]` they take.
function stroke_columns(title: Lettering): ReadonlyMap<number, Span> {
	const columns = new Map<number, Span>()
	const strokes = title.face.flatMap((line, row) => strokes_on(title, line, row))

	for (const [column, y] of strokes) {
		const [first, past] = columns.get(column) ?? [y, y + 1]

		columns.set(column, [Math.min(first, y), Math.max(past, y + 1)])
	}

	return columns
}

// The letter a column lies in, by its place on the title's first line.
function letter_of(title: Lettering, column: number): number {
	const spans = title.spans[0] ?? []

	return Math.max(
		0,
		spans.findIndex((span) => is_within(column + title.lean(0), span)),
	)
}

function drops_of(title: Lettering): ReadonlyArray<Drop> {
	return [...stroke_columns(title)].map(([column, rows], index) => ({
		column,
		rows,
		is_from_top: index % SIDES === 0,
		start:
			BUILD.start +
			BUILD.drop +
			letter_of(title, column) * BUILD.letter +
			(index % SIDES) * BUILD.line,
	}))
}

// The upright stroke at grid cell `at` in the drop's column, blank elsewhere.
function drop_letter(build: Build, drop: Drop, at: Point): string {
	const y = at.y - build.at.y
	const ch = build.title.face[y]?.[at.x - build.at.x] ?? BLANK

	return ch === STROKE && is_within(y, drop.rows) ? ch : BLANK
}

// The drop's cell on grid row `y`: its column moved as far as the slant leans there, past the title
// too, so the streak flies in along the slant.
function drop_cell(build: Build, drop: Drop, y: number): Point {
	return { y, x: build.at.x + drop.column + build.title.lean(y - build.at.y) }
}

// An upright streak's way: in from off the grid's top to its column's last stroke, or from off its
// bottom to its first.
function drop_streak(build: Build, layer: Layer, drop: Drop): Streak {
	const [first, past] = drop.rows
	const grid_h = build.grid.length
	const [origin, step, reach] = drop.is_from_top
		? [-1, 1, build.at.y + past]
		: [grid_h, -1, grid_h - build.at.y - first]

	return {
		build,
		layer,
		start: drop.start,
		reach,
		cell: (distance) => drop_cell(build, drop, origin + step * distance),
		letter: (at) => drop_letter(build, drop, at),
		mark: UPRIGHT,
		tail: TAIL.upright,
	}
}

// Whether the tail shows at `at`: within its length behind the head, where nothing is drawn yet.
function is_tail_on(streak: Streak, at: Point, behind: number): boolean {
	return behind < streak.tail && streak.build.grid[at.y]?.[at.x]?.[0] === BLANK
}

// The cell `distance` along the streak's way, `behind` its head: the letter's line, its ink cooling
// from the head's, or the streak's own line while the tail is on it, passing behind what is drawn.
function paint(streak: Streak, distance: number, behind: number): void {
	const { build, layer } = streak
	const at = streak.cell(distance)
	const ch = streak.letter(at)
	const cool = Math.min(1, behind / streak.tail)

	if (ch !== BLANK) {
		set_cell(build.grid, at, [ch, build.ink(mixed(layer.head, layer.settled, cool))])
	} else if (is_tail_on(streak, at, behind)) {
		set_cell(build.grid, at, [streak.mark, build.ink(mixed(layer.head, FADED, cool))])
	}
}

// The streak at the build's moment: its head flown on past its letter by its tail, so the tail runs
// into the letter, everything behind the head up to the letter's far end drawn.
function fly(streak: Streak): void {
	const share = Math.min(1, (streak.build.time - streak.start) / BUILD.flight)
	const head = share * (streak.reach + streak.tail)
	const last = Math.min(Math.floor(head), streak.reach)

	for (let distance = 1; distance <= last; distance += 1) paint(streak, distance, head - distance)
}

function layer_built(build: Build, layer: Layer): void {
	for (const flight of flights_of(build.title, layer.delay)) fly(row_streak(build, layer, flight))
}

// The title as far as its streaks have built it: the side first, the face's upright streaks and its
// row streaks over it.
function title_built(build: Build): void {
	const { title, colors } = build
	const face = { lines: title.face, head: colors.stroke, settled: colors.face, delay: 0 }

	layer_built(build, {
		lines: title.side,
		head: colors.side_stroke,
		settled: colors.side,
		delay: BUILD.side,
	})
	for (const drop of drops_of(title)) fly(drop_streak(build, face, drop))
	layer_built(build, face)
}

const run_board_theme_codec_over_build = { BUILD, title_built }

export { run_board_theme_codec_over_build }
export type { Build, Colors }
