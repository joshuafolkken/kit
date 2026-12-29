import { run_board_control_characters } from './run-board-control-characters'
import type { TerminalSize } from './run-board-fit'

const { NUL } = run_board_control_characters

// A live `run:board` screen as cells (joshuafolkken/kit#8826): each cell's character and its style
// held in typed arrays, so a frame is composed, compared and written by cell instead of re-scanning
// ANSI text. A character is its code point, or an id past the last code point for a grapheme of
// several; a wide character's second cell holds `CONTINUATION`. A style id names one SGR run and
// hyperlink, interned once for every screen, so the same id means the same style on each.
// A smooth theme makes ever-new colors, so the style table starts afresh between frames once half its
// ids are taken (`renew_styles`): the grids the frame loop keeps are re-encoded into the new table, and
// any other grid made before then is stale and is made again (`is_current`).

// A grid of `rows` × `columns` cells, row by row, and the style table's generation its ids name.
interface Cells {
	rows: number
	columns: number
	chars: Uint32Array
	styles: Uint16Array
	generation: number
}

// The SGR sequences a cell is drawn with, after a reset, and the hyperlink it opens; '' for none.
interface Style {
	sgr: string
	link: string
}

const BLANK = ' '.codePointAt(0) ?? 0
const CONTINUATION = 0
// A cell an overlay never wrote (`run-board-layer.ts`).
const UNSET = 0xff_ff_ff_ff
const DEFAULT_STYLE = 0
const MAX_STYLE = 0xff_ff
// The table starts afresh between frames past half its ids: the half left is far more than one frame
// registers (a 200×50 frame has 10,000 cells; a smooth NOTICE registers a few thousand over seconds).
const RENEW_AT = 0x80_00
// An old id not yet given its new one, while the table starts afresh.
const UNKNOWN_ID = -1
const FIRST_GRAPHEME = 0x11_00_00
const STYLE_KEY_JOIN = NUL
const NO_STYLE: Style = { sgr: '', link: '' }

// The interned styles by id and their ids by key, and how many times the table has started afresh.
interface StyleTable {
	styles: Array<Style>
	ids: Map<string, number>
	generation: number
}

const table: StyleTable = { styles: [], ids: new Map(), generation: 0 }
const graphemes: Array<string> = []
const grapheme_ids = new Map<string, number>()

// The table holding the default style alone.
function reset_table(): void {
	table.styles = [NO_STYLE]
	table.ids = new Map([[STYLE_KEY_JOIN, DEFAULT_STYLE]])
}

reset_table()

// The id of the style `sgr` with `link`, interned on first use; past the id space, the default.
function style_id(sgr: string, link: string): number {
	const key = `${link}${STYLE_KEY_JOIN}${sgr}`
	const known = table.ids.get(key)

	if (known !== undefined) return known
	if (table.styles.length > MAX_STYLE) return DEFAULT_STYLE
	table.ids.set(key, table.styles.length)
	table.styles.push({ sgr, link })

	return table.styles.length - 1
}

function style_of(id: number): Style {
	return table.styles[id] ?? NO_STYLE
}

// The new id of old id `id`, interned from its style in `before` the first time (`ids`, by old id).
function new_id(id: number, before: ReadonlyArray<Style>, ids: Int32Array): number {
	const known = ids[id] ?? UNKNOWN_ID

	if (known !== UNKNOWN_ID) return known
	const style = before[id] ?? NO_STYLE
	const fresh = style_id(style.sgr, style.link)

	ids[id] = fresh

	return fresh
}

// `cells`, of the generation before, given in place the ids its styles have in the new table: the
// same look, so the next frame's diff against it writes only what changed.
function translated(cells: Cells, before: ReadonlyArray<Style>, ids: Int32Array): void {
	if (cells.generation !== table.generation - 1) return
	const { styles } = cells

	for (let index = 0; index < styles.length; index += 1) {
		styles[index] = new_id(styles[index] ?? DEFAULT_STYLE, before, ids)
	}

	cells.generation = table.generation
}

// The table started afresh where half its ids are taken, its generation moved on, and `holders`
// re-encoded into it; every other grid and memo of ids made before is stale. Call it only between
// frames, when no grid being drawn holds an id.
function renew_styles(holders: ReadonlyArray<Cells | undefined>): void {
	if (table.styles.length < RENEW_AT) return
	const before = table.styles
	const ids = new Int32Array(before.length).fill(UNKNOWN_ID)

	reset_table()
	table.generation += 1
	for (const cells of holders) if (cells !== undefined) translated(cells, before, ids)
}

function style_generation(): number {
	return table.generation
}

// The id of one grapheme: its code point where it is one, else an interned id.
function char_id(grapheme: string): number {
	const point = grapheme.codePointAt(0) ?? BLANK

	if (String.fromCodePoint(point) === grapheme) return point
	const known = grapheme_ids.get(grapheme)

	if (known !== undefined) return known
	const id = FIRST_GRAPHEME + graphemes.length

	graphemes.push(grapheme)
	grapheme_ids.set(grapheme, id)

	return id
}

function char_text(id: number): string {
	if (id < FIRST_GRAPHEME) return String.fromCodePoint(id)

	return graphemes[id - FIRST_GRAPHEME] ?? ' '
}

// A grid of `size` with every cell `fill` in the default style.
function cells_of(size: TerminalSize, fill: number = BLANK): Cells {
	const count = size.rows * size.columns

	return {
		rows: size.rows,
		columns: size.columns,
		chars: new Uint32Array(count).fill(fill),
		styles: new Uint16Array(count),
		generation: table.generation,
	}
}

// Whether `cells` is `size` and its style ids name the current table's styles.
function is_current(cells: Cells | undefined, size: TerminalSize): cells is Cells {
	return (
		cells?.rows === size.rows &&
		cells.columns === size.columns &&
		cells.generation === table.generation
	)
}

// `to` made a copy of `from`, which is the same size.
function copy(from: Cells, to: Cells): void {
	to.chars.set(from.chars)
	to.styles.set(from.styles)
}

function put(cells: Cells, index: number, char: number, style: number): void {
	cells.chars[index] = char
	cells.styles[index] = style
}

const run_board_cells = {
	BLANK,
	CONTINUATION,
	DEFAULT_STYLE,
	MAX_STYLE,
	UNSET,
	cells_of,
	char_id,
	char_text,
	copy,
	is_current,
	put,
	renew_styles,
	style_generation,
	style_id,
	style_of,
}

export { run_board_cells }
export type { Cells, Style }
