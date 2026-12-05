import { run_board_labels } from './run-board-labels'
import { run_board_theme_host_flash } from './run-board-theme-host-flash'
import { run_board_theme_host_glow } from './run-board-theme-host-glow'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_parts } from './run-board-theme-host-parts'
import { run_board_theme_host_settle } from './run-board-theme-host-settle'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type {
	Cell,
	Channel,
	FinalCell,
	Grid,
	PartName,
	Point,
	ThemeApi,
	ThemeColors,
	ThemeLayout,
	ThemeModule,
	ThemePart,
	ThemeState,
	ThemeTimeline,
} from './run-board-theme-host-types'
import { run_board_theme_style_memo } from './run-board-theme-style-memo'

// The theme host's frame (joshuafolkken/kit#8917), ported from the confirmed theme demo: the board
// with the typed text laid in, named and cased for the theme, its spinner turning, drawn on by the
// theme, its header colons blinking, an opening or ending over it, and every cell's style finished.

const { BOLD, DIM, ESC, bg, cell_at, code_points, fg, in_capitals, put, row_of, set_cell } =
	run_board_theme_host_grid
const { TICK_MS, next_letter, state_of, step_after, step_of } = run_board_theme_host_state
const { plain_ending, plain_opening } = run_board_theme_host_parts
const { is_settling, is_tail_typed, settle_typed, tail_of } = run_board_theme_host_settle
const { kept } = run_board_theme_style_memo
const { is_glowing } = run_board_theme_host_flash
const { glowed } = run_board_theme_host_glow
const roles_of = run_board_theme_style_memo.owned_of<string>()
const STEPPED = run_board_theme_style_memo.memo_of<string>()

// The spinner keeps kit's own cycle and pace (`run-board-labels.ts`), mapping its frame onto the theme's
// glyphs.
const { SPINNER_FRAMES, SPINNER_INTERVAL_MS } = run_board_labels
const SPINNERS: ReadonlyMap<string, string> = new Map([
	['WARGAMES', '│╱─╲'],
	['BTTF', '│╱─╲'],
	['MATRIX', 'ｦｱｳｴｵｶｷｹｺｻ'],
	['METAL GEAR', '▁▂▃▅▇█▇▅▃▂'],
	['STEINS;GATE', '0123456789'],
	['TERMINATOR', '▖▘▝▗'],
	['MAGI', '┤┘┴└├┌┬┐'],
])
// The header's third row carries the signs column's spinner.
const SIGN_ROW = 2
// The header clocks' colons: lit half a second, dark half a second.
const COLON_MS = 500
const COLON_PHASES = 2
// The board's name, top left; kit's own names for the themes it has.
const BOARD_NAMES: ReadonlyMap<string, string> = new Map([
	['BTTF', 'josh-flux'],
	['MATRIX', 'josh-trace'],
	['WARGAMES', 'josh-wopr'],
])
const NAME_AT = { y: 0, x: 2, w: 14 }
// The progress line's icon sits three cells before its words.
const ICON_BACK = 3
// With smoothness off a wash's color is rounded to steps of six in each channel, so adjacent cells share
// it more often; with it on, drawn as the theme gave it, so a slow change moves one level at a time.
const WASH_STEP = 6
const COLOR_MAX = 255
// A role key is a role and at most one attribute ('body', 'rule:dim').
const KEY_PARTS = 2
const IDLE: ThemeTimeline = { notice: [], progress: [], row: [] }

// The typed text over its span; the rest of the span blank.
function lay_text(grid: Grid, typed: Channel, role: string): void {
	if (typed.index < 0) return
	const { y, x, end } = typed.span
	const cursor = typed.is_typing ? '█' : ''

	grid[y]?.splice(
		x,
		end - x,
		...row_of(`${typed.text.slice(0, typed.length)}${cursor}`, role, end - x),
	)
	if (typed.icon) put(grid, { y, x: x - ICON_BACK }, `${typed.icon} `, role)
}

// The lane's newest cells in the typing color, and the cursor after them while it types.
function type_row(row: Array<Cell>, typed: Channel): void {
	const { from, to } = tail_of(typed)

	for (let at = from; at < to; at++) row[at] = [row[at]?.[0] ?? ' ', 'type']
	if (typed.is_typing) row[to] = ['█', 'type']
}

// A lane added: the frame's own row shows as far as it has typed, its newest cells in the typing color
// while it types and while they settle back (`run-board-theme-host-settle.ts`).
function lay_row(grid: Grid, layout: ThemeLayout, state: ThemeState): void {
	const row = grid[layout.row.y]

	if (!row || state.event.row.length === 0) return
	const shown = layout.row.x + state.row.length

	for (let at = shown; at < layout.w; at++) row[at] = [' ', 'body']
	if (is_tail_typed(state)) type_row(row, state.row)
}

function grid_of(api: ThemeApi, state: ThemeState): Grid {
	const grid = api.board.map((row) => [...row])

	lay_text(grid, state.notice_text, 'notice')
	lay_text(grid, state.progress, 'type')
	lay_row(grid, api.layout, state)

	return grid
}

function is_blank(cell: Cell | undefined): boolean {
	return cell === undefined || cell[0].trim() === ''
}

// The column the base's own name starts on: past the run's mark and the blank after it
// (`run-board-header-names.ts` → `run_part`), so one further right after a mark two columns wide — ✋,
// the run waiting on a person, which a theme draws as two letters.
function name_x(row: ReadonlyArray<Cell>): number {
	const is_wide_mark = is_blank(row[NAME_AT.x]) && !is_blank(row[NAME_AT.x + 1])

	return is_wide_mark ? NAME_AT.x + 1 : NAME_AT.x
}

// The columns the base's own name holds from `x`: from its first cell to a blank before the clocks
// beside it, at most the name field's width — none past the row's end.
function name_room(row: ReadonlyArray<Cell>, x: number): number {
	const field = Array.from({ length: NAME_AT.w }, (_, index) => is_blank(row[x + index]))
	const gap = field.indexOf(true)
	const next = gap === -1 ? -1 : field.indexOf(false, gap)

	return next === -1 ? NAME_AT.w : next - 1
}

// The name over the base's own, blanked on to its field's width, kept within the header's left column
// (joshuafolkken/kit#8917) so a narrow column — a single run's short name — never has it run over the
// clocks beside it.
function board_name(grid: Grid, theme: ThemeModule): void {
	const name = theme.board ?? BOARD_NAMES.get(theme.name) ?? 'josh'
	const row = grid[NAME_AT.y] ?? []
	const x = name_x(row)
	const width = Math.max(name.length, name_room(row, x))
	const [, style] = cell_at(grid, NAME_AT.y, x)

	put(grid, { y: NAME_AT.y, x }, name, style)
	put(grid, { y: NAME_AT.y, x: x + name.length }, ' '.repeat(width - name.length))
}

// The spinner's frame `time` ticks into the run, its fraction kept, so it turns on its own step's
// moment (`own_next`).
function spinner_frame(glyphs: string, time: number): string {
	const cycle = SPINNER_FRAMES.length
	const turn = step_of(time, SPINNER_INTERVAL_MS) % cycle
	const frames = code_points(glyphs)

	return frames[Math.floor((turn * frames.length) / cycle)] ?? ''
}

// The theme's spinner glyphs: its own, else the host's for its name; none where it turns none.
function spinner_of(theme: ThemeModule): string | undefined {
	return theme.spinner ?? SPINNERS.get(theme.name)
}

// Whether the theme turns a spinner on the board `layout` lays out.
function is_spinning(theme: ThemeModule, layout: ThemeLayout): boolean {
	if (!spinner_of(theme)) return false
	const spots = layout.lane_spin_rows.length + (layout.other_spins?.length ?? 0)

	return layout.sign_x >= 0 || spots > 0
}

// When the board drawn at `state` next changes on a period of its own: the spinner's next step, the
// next letter typed (`next_letter`), or the theme's own (`ThemeModule.next_change`), the soonest;
// Infinity where none turns.
function own_next(theme: ThemeModule, layout: ThemeLayout, state: ThemeState): number {
	const spin = is_spinning(theme, layout) ? step_after(state.time, SPINNER_INTERVAL_MS) : Infinity

	return Math.min(spin, next_letter(state), theme.next_change?.(state) ?? Infinity)
}

// The first cell of each running lane; the lane a ROW adds turns only once it arrives.
function lane_spinners(grid: Grid, layout: ThemeLayout, state: ThemeState, frame: string): void {
	const is_coming = state.event.row.length > 0 && state.row.index < 0

	for (const y of layout.lane_spin_rows) {
		if (!is_coming || y !== layout.row.y) {
			set_cell(grid, { y, x: layout.lane_spin_x }, [frame, 'body'])
		}
	}
}

// kit's spinners off the signs column and the lanes, in the theme's glyphs too; a spot past the board's
// cells is left alone, so no row is grown with a hole in it.
function other_spinners(grid: Grid, layout: ThemeLayout, frame: string): void {
	const spins = (layout.other_spins ?? []).filter((at) => grid[at.y]?.[at.x] !== undefined)

	for (const at of spins) set_cell(grid, at, [frame, 'body'])
}

// Laid before the theme draws, so an effect that takes those cells covers it.
function lay_spinner(grid: Grid, layout: ThemeLayout, theme: ThemeModule, state: ThemeState): void {
	const glyphs = spinner_of(theme)

	if (!glyphs) return
	const frame = spinner_frame(glyphs, state.time)

	if (layout.sign_x >= 0) set_cell(grid, { y: SIGN_ROW, x: layout.sign_x }, [frame, 'body'])
	lane_spinners(grid, layout, state, frame)
	other_spinners(grid, layout, frame)
}

function is_colon_dark(tick: number): boolean {
	return Math.floor((tick * TICK_MS) / COLON_MS) % COLON_PHASES === 1
}

// A colon an effect has repainted is left alone.
function dim_colon(grid: Grid, at: Point): void {
	const [ch, style] = cell_at(grid, at.y, at.x)

	if (ch === ':' && style === 'body') set_cell(grid, at, [':', 'body:dim'])
}

function blink_colons(grid: Grid, layout: ThemeLayout, theme: ThemeModule, tick: number): void {
	if (!theme.colons || !is_colon_dark(tick)) return

	for (const at of layout.head_colons) dim_colon(grid, at)
}

function color_of(colors: ThemeColors, role: string): string {
	const named: Readonly<Partial<Record<string, string>>> = colors

	return named[role] ?? colors.body
}

// A role key's SGR: the theme's color for the role (its body color for an unknown one), dim or bold.
function role_style_of(colors: ThemeColors, key: string): string {
	const [role = '', attribute] = key.split(':', KEY_PARTS)
	const color = fg(color_of(colors, role))

	if (attribute === 'dim') return `${color}${DIM}`

	return attribute === 'bold' ? `${color}${BOLD}` : color
}

// `role_style_of`, worked out once per theme's colors and key (`run-board-theme-style-memo.ts`).
function role_style(colors: ThemeColors, key: string): string {
	return kept(roles_of(colors), key, () => role_style_of(colors, key))
}

function step_value(value: string): string {
	const level = Math.round(Number(value) / WASH_STEP) * WASH_STEP

	return String(Math.min(COLOR_MAX, level))
}

// Each channel of 'r;g;b' rounded to the nearest step, capped at full; worked out once per color.
function stepped(color: string): string {
	return kept(STEPPED, color, () => color.replaceAll(/\d+/gu, (value) => step_value(value)))
}

// A cell's painted style: an SGR the theme wrote, or its role's.
function painted_of(theme: ThemeModule, style: string): string {
	return style.startsWith(ESC) ? style : role_style(theme.colors, style)
}

// Whether the theme washes behind a cell painted `painted`: it has a wash and the style sets no
// background of its own.
function is_washed(theme: ThemeModule, painted: string): boolean {
	return theme.background !== undefined && !painted.includes('48;2;')
}

// The wash the theme asks for at `at`, as it gave it: '' for none.
function wash_at(theme: ThemeModule, state: ThemeState, at: Point): string {
	return theme.background?.(at.x, at.y, state.tick, state) ?? ''
}

// A wash as it is drawn with smoothness off: stepped, '' for none. With it on the wash is drawn as the
// theme gave it (`run-board-theme-host-cells.ts` → `rewashed`).
function washed(wash: string): string {
	return wash ? stepped(wash) : ''
}

// A frame as the theme drew it, its styles not yet finished, the state it was drawn in, whether it
// moves before the next tick (`ThemeModule.moving`), and the time it next changes on a period of its own
// — the spinner's or the theme's (`own_next`), in ticks as its state's `time`.
interface DrawnFrame {
	grid: Grid
	state: ThemeState
	is_moving: boolean
	next_time: number
}

// The board as the theme draws it `time` ticks into its run — the tick, and the share of it gone by an
// effect may move on — before an opening or ending and before styles finish.
// A flash's afterglow finished: each cell it marked blended in the theme's colors over its wash
// (`run-board-theme-host-glow.ts`).
function glow_over(grid: Grid, theme: ThemeModule, state: ThemeState): void {
	glowed(grid, {
		painted: (style) => painted_of(theme, style),
		wash: (at) => wash_at(theme, state, at),
		body: theme.colors.body,
	})
}

// What the host lays over a theme's drawing: the progress line and a ROW's newest cells settling, the
// colons blinking, a flash's afterglow finished.
function laid_over(grid: Grid, api: ThemeApi, theme: ThemeModule, state: ThemeState): void {
	settle_typed({ grid, api, state }, theme.colors)
	blink_colons(grid, api.layout, theme, state.tick)
	if (is_glowing(state)) glow_over(grid, theme, state)
}

function drawn(
	theme: ThemeModule,
	api: ThemeApi,
	timeline: ThemeTimeline,
	time: number,
): DrawnFrame {
	const state = state_of(api.layout, timeline, time, theme.letter_ms)
	const { tick } = state
	const grid = grid_of(api, state)

	board_name(grid, theme)
	if (theme.capitals) in_capitals(grid)
	lay_spinner(grid, api.layout, theme, state)
	theme.draw(grid, state, tick)
	laid_over(grid, api, theme, state)

	return {
		grid,
		state,
		is_moving: theme.moving?.(state) === true || is_settling(state),
		next_time: own_next(theme, api.layout, state),
	}
}

// The opening or ending a theme plays: its own, or the host's plain one.
function part_of(theme: ThemeModule, layout: ThemeLayout, name: PartName): ThemePart {
	const own = theme[name]

	if (own) return own

	return name === 'opening' ? plain_opening(theme.name, layout) : plain_ending(theme.name, layout)
}

// The theme's opening or ending `time` ticks into it, drawn over its idle board, before styles finish;
// it moves as the part does, and changes next where the part or the board under it does.
function part_drawn(theme: ThemeModule, api: ThemeApi, name: PartName, time: number): DrawnFrame {
	const frame = drawn(theme, api, IDLE, time)
	const part = part_of(theme, api.layout, name)

	part.draw(frame.grid, frame.state.tick, frame.state)

	return {
		...frame,
		is_moving: part.moving?.(frame.state) === true,
		next_time: Math.min(frame.next_time, part.next_change?.(frame.state) ?? Infinity),
	}
}

// A finished cell's whole SGR: its painted style, then its wash's background last, so a change of
// wash alone shows as a change at the end of the sequence.
function sgr_of([, painted, behind]: FinalCell): string {
	return behind ? `${painted}${bg(behind)}` : painted
}

const run_board_theme_host_frame = {
	blink_colons,
	drawn,
	is_washed,
	lay_spinner,
	painted_of,
	part_drawn,
	part_of,
	role_style,
	sgr_of,
	spinner_frame,
	stepped,
	wash_at,
	washed,
}

export { run_board_theme_host_frame }
export type { DrawnFrame }
