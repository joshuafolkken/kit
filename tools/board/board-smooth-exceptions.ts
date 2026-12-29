import { run_board_cells } from '#scripts/run/board/run-board-cells'
import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme_host_frame } from '#scripts/run/board/theme/host/run-board-theme-host-frame'
import { run_board_theme_host_settle } from '#scripts/run/board/theme/host/run-board-theme-host-settle'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'

const ESC = '\u{1B}'

// `josh board:smooth-check`'s accepted exceptions to "at every tick boundary the smooth-on picture equals
// the smooth-off one" (`.claude-theme/skills/board-theme-author/theme-motion.md` → "The 20 fps mode"). Each is a
// shape a differing cell must fit — which part of its style differs, by how much, and for the row tail
// where and for how long; anything else is a real difference. A new exception is a deliberate edit here.

type Kind = 'real' | 'wash' | 'row_tail'
type Accepted = Exclude<Kind, 'real'>

// The exceptions, by the decision that made each.
const EXCEPTIONS: ReadonlyArray<{ kind: Accepted; decision: string }> = [
	{ kind: 'wash', decision: 'a background wash is not rounded with smoothness on (6e58bd87e)' },
	{ kind: 'row_tail', decision: "a ROW's newest letters ease back after typing (791803632)" },
]

const { style_of } = run_board_cells
const { ROW_SETTLE_TICKS, tail_of } = run_board_theme_host_settle
const ESC_BRACKET = `${ESC}[`
const SEPARATOR = ';'
const RGB_CHANNELS = 3
// A true-color part's channels follow its code and `2` ('38;2;r;g;b').
const RGB_FROM = 2
const PART_JOIN = '|'
const CHANNEL_LEVELS = 256
const FOREGROUND = /^(?:3\d|9\d)(?:;|$)/u
const BACKGROUND = /^(?:4\d|10\d)(?:;|$)/u
// The scenes a ROW types in: the demo's ROW event.
const ROW_SCENES: ReadonlySet<Scene> = new Set<Scene>(['r'])
// A row wider than any tail, to read the tail's width off `tail_of`.
const PROBE_LENGTH = 100

// `level` as the wash's rounding leaves it.
function stepped_level(level: number): number {
	const [red] = run_board_theme_host_frame.stepped(`${String(level)};0;0`).split(SEPARATOR)

	return Number(red)
}

// The most a wash channel moves when rounded to its steps (`run-board-theme-host-frame.ts` → `stepped`).
function wash_reach(): number {
	const levels = Array.from({ length: CHANNEL_LEVELS }, (_, level) => level)

	return Math.max(...levels.map((level) => Math.abs(stepped_level(level) - level)))
}

// The cells a ROW's settling tail spans (`run-board-theme-host-settle.ts` → `tail_of`).
function tail_width(): number {
	const span = { y: 0, x: 0, end: PROBE_LENGTH }
	const row = run_board_theme_host_state.channel('row', [], { span, time: 0 })
	const { from, to } = tail_of({ ...row, length: PROBE_LENGTH })

	return to - from
}

const WASH_REACH = wash_reach()
const TAIL_WIDTH = tail_width()

// A style's foreground, background and other parts.
interface Parts {
	fg: string
	bg: string
	rest: string
}

// The parts of `all` that `pattern` matches, joined.
function picked(all: ReadonlyArray<string>, pattern: RegExp): string {
	return all.filter((part) => pattern.test(part)).join(PART_JOIN)
}

// A style (as `run-board-sgr.ts` writes it: one sequence a part) split into its colors and the rest.
function parts_of(sgr: string): Parts {
	const all = sgr
		.split(ESC_BRACKET)
		.slice(1)
		.map((part) => part.slice(0, -1))
	const rest = all.filter((part) => !FOREGROUND.test(part) && !BACKGROUND.test(part))

	return {
		fg: picked(all, FOREGROUND),
		bg: picked(all, BACKGROUND),
		rest: rest.toSorted((left, right) => left.localeCompare(right)).join(PART_JOIN),
	}
}

// The channels of a true-color part ('48;2;r;g;b'); none for any other.
function rgb_of(part: string): Array<number> {
	const values = part.split(SEPARATOR).slice(RGB_FROM).map(Number)

	return values.length === RGB_CHANNELS ? values : []
}

// Whether two backgrounds differ by no more than a wash's rounding in each channel.
function is_wash_near(on: string, off: string): boolean {
	const [on_rgb, off_rgb] = [rgb_of(on), rgb_of(off)]

	if (on_rgb.length === 0 || off_rgb.length === 0) return false

	return on_rgb.every(
		(value, index) => Math.abs(value - (off_rgb[index] ?? -CHANNEL_LEVELS)) <= WASH_REACH,
	)
}

// The backgrounds equal, or apart by no more than a wash's rounding.
function is_wash_or_same(on: string, off: string): boolean {
	return on === off || is_wash_near(on, off)
}

// The shape two styles of the same glyph differ in, each exception covering its own part: the
// background within a wash's rounding is a wash; a foreground that differs as well is a row tail (a
// tail cell on a washed board differs in both), if where and when fit; anything else is real.
function style_kind(on: Parts, off: Parts): Kind {
	if (on.rest !== off.rest || !is_wash_or_same(on.bg, off.bg)) return 'real'

	return on.fg === off.fg ? 'wash' : 'row_tail'
}

// The kind of each style pair seen at one boundary, worked out once.
type KindMemo = Map<string, Kind>

function cell_kind(styles: { on: number; off: number }, memo: KindMemo): Kind {
	const key = `${String(styles.on)}:${String(styles.off)}`
	const known = memo.get(key)

	if (known !== undefined) return known
	const kind = style_kind(parts_of(style_of(styles.on).sgr), parts_of(style_of(styles.off).sgr))

	memo.set(key, kind)

	return kind
}

// Where a run's row tails are judged: its scene, the board's width, and how many boundaries in a row
// have shown one so far.
interface TailContext {
	scene: Scene
	columns: number
	run: number
}

// Whether cells (by index, ascending) are one unbroken run on one row.
function is_one_run(indices: ReadonlyArray<number>, columns: number): boolean {
	const first = indices[0] ?? 0
	const last = indices.at(-1) ?? 0

	return (
		last - first + 1 === indices.length &&
		Math.floor(first / columns) === Math.floor(last / columns)
	)
}

// Whether the row-tail-shaped cells at one boundary fit a ROW's settling tail: in a scene a ROW types
// in, no wider than the tail, one run on one row, and no more boundaries in a row than it settles for.
function is_row_tail(indices: ReadonlyArray<number>, context: TailContext): boolean {
	if (!ROW_SCENES.has(context.scene) || indices.length > TAIL_WIDTH) return false

	return is_one_run(indices, context.columns) && context.run < ROW_SETTLE_TICKS
}

// The kinds of one boundary's differing cells (by index, ascending) with their row-tail shapes judged:
// accepted where they fit a tail, else real; the context's run of tail boundaries advanced or ended.
function settled(
	kinds: ReadonlyArray<Kind>,
	indices: ReadonlyArray<number>,
	context: TailContext,
): Array<Kind> {
	const tails = indices.filter((_, at) => kinds[at] === 'row_tail')

	if (tails.length === 0) context.run = 0
	if (tails.length === 0 || is_row_tail(tails, context)) return [...kinds]

	return kinds.map((kind) => (kind === 'row_tail' ? 'real' : kind))
}

// `settled`, the run of tail boundaries advanced where one showed.
function judged(
	kinds: ReadonlyArray<Kind>,
	indices: ReadonlyArray<number>,
	context: TailContext,
): Array<Kind> {
	const result = settled(kinds, indices, context)

	if (result.includes('row_tail')) context.run += 1

	return result
}

const board_smooth_exceptions = {
	EXCEPTIONS,
	TAIL_WIDTH,
	WASH_REACH,
	cell_kind,
	judged,
	parts_of,
	style_kind,
}

export { board_smooth_exceptions }
export type { Accepted, Kind, KindMemo, TailContext }
