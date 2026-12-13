import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { Grid, ThemeState } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import type { Mark } from './run-board-theme-codec-context'

// The codec NOTICE's prelude, before its ALERT: the TV blacks out with a name in its corner, first
// large, then small; it comes back on a white frame, and a "!" alone pops up beside the notice and
// tints pink; the ALERT follows. The blackout is Psycho Mantis's own (METAL GEAR SOLID, youtube
// EJoH7x13YZE, measured frame by frame: the hard cut to black at 7.20 s, the name large at once,
// right-aligned at the top right, until 9.69 s; a hard cut, no shrinking, to the same name small and
// letter-spaced, its top on the same line, until 17.43 s; a white frame as the picture comes back).
// The name here sits at the top LEFT, as the user asked, its margins the original's mirrored; the
// large form is our own three-row block letters. Held 1.25 s large and 0.75 s small here, not the
// original's 2.49 s and 7.74 s. The "!" is a guard's (youtube JjPpX1g1juo 75.53 s: white for its first
// 0.70 s, pink from 76.23 s, the radar's ALERT at 76.97 s).

const { banner } = run_board_theme_host_fonts
const { BOLD, bg, fg, put, repeated } = run_board_theme_host_grid
const { NOTICE_END, PEAK_TICKS, TICK_MS } = run_board_theme_host_state

// The prelude's beats, in ticks from the notice's start: black with the name large, then small, the
// white frame, the "!" white, pink.
const NAME_LARGE = 25
const NAME_SMALL = 15
const BLACK = NAME_LARGE + NAME_SMALL
const WHITE = 1
const MARK_WHITE = 14
const MARK_PINK = 15
const PRELUDE = BLACK + WHITE + MARK_WHITE + MARK_PINK
// The NOTICE builds the prelude longer before it peaks, and lasts that much longer; ALERT, EVASION
// and CAUTION keep their own lengths.
const PEAK = PEAK_TICKS + PRELUDE
const LASTS = PEAK + NOTICE_END
// SOUND 2's alert whine, ms after the alert's start (NnLBZFgFhZY 32.00 and 32.81 s) — the single
// source of the moment the warning sounds: the notice's text starts typing then, on every sound mode,
// so the picture is the same with or without the whine.
const ALERT_WHINE_MS = 810
const TYPED_FROM = PRELUDE + ALERT_WHINE_MS / TICK_MS

// The name's colors are the blackout's measured greens, the large brighter; its margins the original's
// mirrored (the large 3.6% of the width from the left, the small 2.7%; both 4% of the height from the
// top). A large letter is three cells wide and a cell apart (`run-board-theme-host-fonts.ts` → `banner`).
const NAME = {
	large: { text: 'JOSHUA', color: '0;185;0', side: 0.036 },
	small: { text: 'J O S H U A', color: '0;161;0', side: 0.027 },
	top: 0.04,
}
const LARGE_STEP = 4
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

// The black screen with the name at the top left: large for its first beat, then small on the same top.
function blackout(grid: Grid, age: number): void {
	const width = grid[0]?.length ?? 0
	const top = Math.round(grid.length * NAME.top)
	const look = age < NAME_LARGE ? NAME.large : NAME.small
	const at = { x: Math.round(width * look.side), top }
	const style = `${fg(look.color)}${BOLD}${bg(SCREEN.black)}`

	screen(grid, SCREEN.black)
	if (look === NAME.small) put(grid, { y: top, x: at.x }, look.text, style)
	else banner(grid, { ...at, w: look.text.length * LARGE_STEP - 1 }, look.text, style)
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

	if (age < BLACK) blackout(grid, age)
	else if (age < BLACK + WHITE) screen(grid, SCREEN.white)
	else bang(grid, state, look)
}

const run_board_theme_codec_prelude = {
	ALERT_WHINE_MS,
	LASTS,
	PEAK,
	PRELUDE,
	TYPED_FROM,
	alert_state,
	is_prelude,
	prelude,
}

export { run_board_theme_codec_prelude }
