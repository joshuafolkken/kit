import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Grid, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Mark } from './run-board-theme-codec-context'

// The codec NOTICE's prelude, before its ALERT: the TV blacks out with a name in its corner, comes
// back on a white frame, and a "!" alone pops up beside the notice and tints pink; the ALERT follows.
// The blackout is Psycho Mantis's own (METAL GEAR SOLID, youtube EJoH7x13YZE 7.19–17.43 s:
// the hard cut to black, the green name letter-spaced at the top right, a white frame as the picture
// comes back), held 1.25 s here, not its 10.2 s. The "!" is a guard's (youtube JjPpX1g1juo 75.53 s:
// white for its first 0.70 s, pink from 76.23 s, the radar's ALERT at 76.97 s).

const { BOLD, bg, fg, put, repeated } = run_board_theme_host_grid
const { NOTICE_END, PEAK_TICKS } = run_board_theme_host_state

// The prelude's beats, in ticks from the notice's start: black, the white frame, the "!" white, pink.
const BLACK = 25
const WHITE = 1
const MARK_WHITE = 14
const MARK_PINK = 15
const PRELUDE = BLACK + WHITE + MARK_WHITE + MARK_PINK
// The NOTICE builds the prelude longer before it peaks, and lasts that much longer; ALERT, EVASION
// and CAUTION keep their own lengths.
const PEAK = PEAK_TICKS + PRELUDE
const LASTS = PEAK + NOTICE_END

// The name's color is the blackout's measured green; its margins are the original's (2.7% of the
// width from the right, 4% of the height from the top).
const NAME = { text: 'J O S H U A', color: '3;161;8', right: 0.027, top: 0.04 }
const SCREEN = { black: '0;0;0', white: '255;255;255' }
const BANG = { white: SCREEN.white, pink: '255;190;215' }

// The notice as the ALERT counts it: its age and its build from the ALERT's start, after the prelude.
function alert_state(state: ThemeState): ThemeState {
	const { notice } = state

	if (notice.index < 0) return state

	return {
		...state,
		notice: { ...notice, age: notice.age - PRELUDE, total: notice.total - PRELUDE },
	}
}

function is_prelude(state: ThemeState): boolean {
	const { notice } = state

	return notice.index >= 0 && notice.is_typing && notice.age < PRELUDE
}

// Every cell in one color, the board's text gone under it.
function screen(grid: Grid, color: string): void {
	for (const [y, row] of grid.entries()) {
		put(grid, { y, x: 0 }, repeated(' ', row.length), bg(color))
	}
}

function blackout(grid: Grid): void {
	const width = grid[0]?.length ?? 0
	const x = width - Math.round(width * NAME.right) - NAME.text.length
	const y = Math.round(grid.length * NAME.top)

	screen(grid, SCREEN.black)
	put(grid, { y, x }, NAME.text, `${fg(NAME.color)}${BOLD}${bg(SCREEN.black)}`)
}

// The "!" alone where the ALERT's own mark blinks next, white as it pops up, then pink.
function bang(grid: Grid, state: ThemeState, look: Mark): void {
	const color = state.notice.age < BLACK + WHITE + MARK_WHITE ? BANG.white : BANG.pink

	put(grid, { y: state.notice.span.y, x: look.x }, ` ${look.glyph} `, `${fg(color)}${BOLD}`)
}

// The prelude over the board at `state`, the notice's own: the blackout, the white frame, the "!".
function prelude(grid: Grid, state: ThemeState, look: Mark): void {
	if (!is_prelude(state)) return
	const { age } = state.notice

	if (age < BLACK) blackout(grid)
	else if (age < BLACK + WHITE) screen(grid, SCREEN.white)
	else bang(grid, state, look)
}

const run_board_theme_codec_prelude = { LASTS, PEAK, PRELUDE, alert_state, is_prelude, prelude }

export { run_board_theme_codec_prelude }
