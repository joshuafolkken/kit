import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { Channel, Grid, ThemeApi, ThemeColors, ThemeState } from './run-board-theme-host-types'

// Typed text settles back from the typing color, in every theme (joshuafolkken/kit#8917): the host lays
// it in the 'type' role (`run-board-theme-host-frame.ts`); once its last letter lands, each cell still in
// that role blends to the color the board gives it — the body text and its marks' own colors.
// - The progress line, over three seconds (kit only — the demo keeps it in the typing color). The notice
//   keeps its role color.
// - A ROW's newest three cells, over half a second, while the run is smooth (`ThemeTimeline.is_smooth`):
//   three cells need no longer to read as easing back, and a longer glow would trail the next event.
//   Smoothness off they drop to the row's color with the cursor, as before.

const { BOLD, DIM, cell_at, fg, mixed, set_cell } = run_board_theme_host_grid

const SETTLE_TICKS = 60
const ROW_SETTLE_TICKS = 10
// A typed lane's newest cells, laid in the typing color.
const TYPE_TAIL = 3
// The progress line's icon sits three columns before its text, laid in the same role.
const ICON_LEAD = 3
const KEY_PARTS = 2
const TRUE_COLOR = /38;2;(\d+;\d+;\d+)/u
const ROLE = 'type'

interface Settle {
	grid: Grid
	api: ThemeApi
	state: ThemeState
}

// One place settling: its channel, the columns it blends on its row and the ticks the blend takes.
interface Place {
	channel: Channel
	from: number
	to: number
	ticks: number
}

// The ticks since `channel`'s last letter landed; undefined while it types or before it starts.
function since_of(channel: Channel): number | undefined {
	if (channel.index < 0 || channel.is_typing) return undefined

	return channel.cooled
}

const INKS: Readonly<Partial<Record<string, string>>> = { dim: DIM, bold: BOLD }

// A base cell's color 'r;g;b' and its attribute: a role key through the theme's colors, an SGR as is.
function role_look(key: string, colors: ThemeColors): { rgb: string; ink: string } {
	const [role, attribute] = key.split(':', KEY_PARTS)
	const named: Readonly<Partial<Record<string, string>>> = colors

	return { rgb: named[String(role)] ?? colors.body, ink: INKS[String(attribute)] ?? '' }
}

function look_of(style: string, colors: ThemeColors): { rgb: string; ink: string } {
	const sgr = TRUE_COLOR.exec(style)

	if (sgr) return { rgb: String(sgr[1]), ink: '' }

	return role_look(style, colors)
}

// A cell's style `share` of the way into the settle: the typing color blended toward the base cell's,
// the base's own style once there.
function blended(colors: ThemeColors, share: number, base: string): string {
	const look = look_of(base, colors)

	if (share >= 1) return base

	return `${fg(mixed(colors[ROLE], look.rgb, share))}${look.ink}`
}

// The columns of a typed lane's newest cells: up to `TYPE_TAIL` before the next letter's.
function tail_of(row: Channel): { from: number; to: number } {
	const to = row.span.x + row.length

	return { from: Math.max(row.span.x, to - TYPE_TAIL), to }
}

// Whether the ROW's newest cells are on their way back at `state`: only while the run is smooth.
function is_row_settling(state: ThemeState): boolean {
	const since = since_of(state.row)

	return state.event.is_smooth === true && since !== undefined && since < ROW_SETTLE_TICKS
}

// Whether the ROW's newest cells are laid in the typing color: while it types, and while they settle.
function is_tail_typed(state: ThemeState): boolean {
	return state.row.is_typing || is_row_settling(state)
}

// Whether any typed color is on its way back at `state`: it moves between ticks, the blend read on the
// continuous time.
function is_settling(state: ThemeState): boolean {
	const since = since_of(state.progress)

	return (since !== undefined && since < SETTLE_TICKS) || is_row_settling(state)
}

// The share of the way back `place` has come, on its channel's own continuous time — each tick's
// boundary at the tick's own; undefined while it types or before it starts.
function share_of(place: Place): number | undefined {
	const cooled = since_of(place.channel)

	if (cooled === undefined) return undefined
	const { time, tick } = place.channel

	return Math.min(1, (cooled + time - tick) / place.ticks)
}

// Only the cells still in the typing role: a theme's own drawing over them stays.
function settle(frame: Settle, colors: ThemeColors, place: Place): void {
	const share = share_of(place)

	if (share === undefined) return
	const { y } = place.channel.span

	for (let at = place.from; at < place.to; at++) {
		const [ch, style] = cell_at(frame.grid, y, at)
		const [, base] = cell_at(frame.api.board, y, at)

		if (style === ROLE) set_cell(frame.grid, { y, x: at }, [ch, blended(colors, share, base)])
	}
}

// The progress line, its icon with it.
function progress_place(progress: Channel): Place {
	const { x, end } = progress.span

	return { channel: progress, from: Math.max(0, x - ICON_LEAD), to: end, ticks: SETTLE_TICKS }
}

// The progress line, and the ROW's newest cells while they settle.
function settle_typed(frame: Settle, colors: ThemeColors): void {
	const { progress, row } = frame.state
	const row_place = { channel: row, ...tail_of(row), ticks: ROW_SETTLE_TICKS }

	settle(frame, colors, progress_place(progress))
	if (is_row_settling(frame.state)) settle(frame, colors, row_place)
}

const run_board_theme_host_settle = {
	ROW_SETTLE_TICKS,
	SETTLE_TICKS,
	is_settling,
	is_tail_typed,
	look_of,
	settle_typed,
	since_of,
	tail_of,
}

export { run_board_theme_host_settle }
