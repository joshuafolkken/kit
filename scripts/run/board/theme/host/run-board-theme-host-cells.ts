import { run_board_cells } from '#scripts/run/board/run-board-cells'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import {
	run_board_theme_style_memo,
	type Memo,
} from '#scripts/run/board/theme/run-board-theme-style-memo'
import { run_board_theme_host_frame, type DrawnFrame } from './run-board-theme-host-frame'
import type { Point, ThemeModule } from './run-board-theme-host-types'

// A theme host frame's style ids for kit's screen cells (joshuafolkken/kit#8917): each cell's id of its
// whole SGR — the painted style with the background wash last, so two cells that differ in the wash
// alone have different styles.

const { style_generation, style_id } = run_board_cells
const { is_washed, painted_of, sgr_of, wash_at, washed } = run_board_theme_host_frame
const { kept, memo_of } = run_board_theme_style_memo
// The painted styles a frame uses are a few dozen and their washes a few hundred: each painted style
// keeps the ids of its washes, both bounded (`run-board-theme-style-memo.ts`), for the style table's
// generation they were interned in.
const PAINTED_LIMIT = 256
const WASH_LIMIT = 1024
const IDS = { generation: style_generation(), memo: memo_of<Memo<number>>(PAINTED_LIMIT) }

// The kept ids, dropped where the style table has started afresh since they were interned.
function ids_now(): Memo<Memo<number>> {
	if (IDS.generation === style_generation()) return IDS.memo
	IDS.generation = style_generation()
	IDS.memo = memo_of<Memo<number>>(PAINTED_LIMIT)

	return IDS.memo
}

// The style id of a painted style and wash, their whole SGR interned once per pair.
function id_of(painted: string, behind: string): number {
	const washes = kept(ids_now(), painted, () => memo_of<number>(WASH_LIMIT))

	return kept(washes, behind, () => style_id(sgr_of(['', painted, behind]), ''))
}

// The style ids of a frame's cells, row by row `columns` wide.
interface Styled {
	styles: Uint16Array
	columns: number
}

const NO_ID = -1

// One pass over a drawn frame: the point every cell's wash is asked at, and the last cell's style and
// wash and the id they gave — the next cell with the same ones, most of a row, takes its id with no
// lookup. An id depends on the style and the wash alone, so the last one holds across rows.
interface Pass {
	frame: DrawnFrame
	theme: ThemeModule
	at: Point
	style: string | undefined
	painted: string
	is_washed: boolean
	// Whether the run is smooth: its washes drawn as given, not stepped (`washed`).
	is_smooth: boolean
	// The wash as the theme gave it, and as it is drawn (stepped): two washes may step alike.
	wash: string
	behind: string
	id: number
}

// The pass's painted style moved to `style`'s, where it is another.
function restyled(pass: Pass, style: string): void {
	if (style === pass.style) return
	pass.style = style
	pass.painted = painted_of(pass.theme, style)
	pass.is_washed = is_washed(pass.theme, pass.painted)
	pass.id = NO_ID
}

// The pass's wash moved to `wash`, and its id to the one its stepped wash gives where that is another.
function rewashed(pass: Pass, wash: string): void {
	const behind = pass.is_smooth ? wash : washed(wash)

	pass.wash = wash
	if (pass.id !== NO_ID && behind === pass.behind) return
	pass.behind = behind
	pass.id = id_of(pass.painted, behind)
}

// The style id of the cell at `pass.at` painted `style`: the last cell's where its style and wash match.
function cell_id(pass: Pass, style: string): number {
	restyled(pass, style)
	const wash = pass.is_washed ? wash_at(pass.theme, pass.frame.state, pass.at) : ''

	if (pass.id === NO_ID || wash !== pass.wash) rewashed(pass, wash)

	return pass.id
}

// Row `pass.at.y`'s style ids into `into`, as far as its columns reach.
function style_row(pass: Pass, into: Styled): void {
	const { at } = pass
	const row = pass.frame.grid[at.y] ?? []
	const end = Math.min(row.length, into.columns)

	for (at.x = 0; at.x < end; at.x += 1) {
		into.styles[at.y * into.columns + at.x] = cell_id(pass, row[at.x]?.[1] ?? '')
	}
}

// The style id of every cell of a drawn frame in `size`'s layout, worked out in one pass with no
// finished cell built (`run-board-theme-host-final-fixture.ts` finishing each cell gives the same ids);
// 0 outside the frame. Its washes are stepped unless the run is smooth.
function styles_of(
	frame: DrawnFrame,
	theme: ThemeModule,
	size: TerminalSize,
	is_smooth: boolean,
): Uint16Array {
	const into: Styled = { styles: new Uint16Array(size.rows * size.columns), columns: size.columns }
	const at: Point = { x: 0, y: 0 }
	const pass: Pass = {
		frame,
		theme,
		at,
		style: undefined,
		painted: '',
		is_washed: false,
		is_smooth,
		wash: '',
		behind: '',
		id: NO_ID,
	}

	for (at.y = 0; at.y < Math.min(size.rows, frame.grid.length); at.y += 1) style_row(pass, into)

	return into.styles
}

const run_board_theme_host_cells = { styles_of }

export { run_board_theme_host_cells }
