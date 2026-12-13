import { run_board_theme_host_flash } from '#scripts/run/board/theme/host/run-board-theme-host-flash'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	ThemeApi,
	ThemeModule,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_codec_alert, type Phase } from './run-board-theme-codec-alert'
import {
	run_board_theme_codec_context,
	type Codec,
	type Paint,
} from './run-board-theme-codec-context'
import { run_board_theme_codec_data } from './run-board-theme-codec-data'
import { run_board_theme_codec_field } from './run-board-theme-codec-field'
import { run_board_theme_codec_opening } from './run-board-theme-codec-opening'
import { run_board_theme_codec_over } from './run-board-theme-codec-over'
import { run_board_theme_codec_panel } from './run-board-theme-codec-panel'
import { run_board_theme_codec_prelude } from './run-board-theme-codec-prelude'
import { run_board_theme_codec_talk } from './run-board-theme-codec-talk'

// The METAL GEAR theme (joshuafolkken/kit#8917), ported from the confirmed theme demo
// (`fixed-v21-theme-demo.mjs`, theme 4, `metal_gear`).
// Idle: status block, codec on standby and the radar in the panel.
// PROGRESS: a codec call inside the panel — a bust portrait either end, the frequency and voice
// bars between them; THROUGHPUT and USAGE stay.
// ROW: the radar takes the area and a new contact pings on it; "?" beside the lane.
// NOTICE: a prelude — the TV blacks out, then a "!" alone — then ALERT — the jammed radar and the countdown take the area, the header shouts, the screen
// flashes; then EVASION in the area, then CAUTION back in the panel.

const { BOLD, bg, fg } = run_board_theme_host_grid
const { active, LINGER } = run_board_theme_host_state
const { notice_trace, peak_flash, start_flash } = run_board_theme_host_flash
const { COLORS, NOTES, SPINNER } = run_board_theme_codec_data
const { alert_header, alert_pulse, alert_screen, alert_wave, phase_of } =
	run_board_theme_codec_alert
const { codec_screen } = run_board_theme_codec_talk
const { contact_screen } = run_board_theme_codec_field
const { idle_panel, idle_sweep, is_idle_sweeping, mark } = run_board_theme_codec_panel
const { opening_of } = run_board_theme_codec_opening
const { over_of } = run_board_theme_codec_over
const { LASTS, PEAK, TYPED_FROM, alert_state, is_prelude, prelude } = run_board_theme_codec_prelude

const ROW_TAIL = 20
const PROGRESS_TAIL = 12
const TRACE_COLOR = '255;230;60'
const FLASH = { white: '255;255;255', red: '200;20;20' }
const START_FLASH = `${fg(FLASH.white)}${BOLD}${bg(FLASH.red)}`
const PEAK_FLASH = `${fg(FLASH.red)}${BOLD}${bg(FLASH.white)}`

// ALERT and EVASION take the area; CAUTION is back in the panel.
function is_alert_screen(now: Phase | undefined): now is Phase {
	return now !== undefined && now.label !== 'CAUTION'
}

// The contact screen is up while a lane types and a second after; the codec's while the now line does.
function is_contact(state: ThemeState): boolean {
	return active(state.row, ROW_TAIL + LINGER)
}

function is_talking(state: ThemeState): boolean {
	return active(state.progress, PROGRESS_TAIL + LINGER)
}

function metal_gear_area(codec: Codec, paint: Paint, now: Phase | undefined): void {
	const { s } = paint

	if (is_alert_screen(now)) alert_screen(codec, paint, now)
	else if (is_contact(s)) contact_screen(codec, paint)
	else if (is_talking(s)) codec_screen(codec, paint)
	else idle_panel(codec, paint, now)
}

// Whether an event plays: the prelude, an alert phase, CAUTION too, or either screen up.
function is_playing(state: ThemeState): boolean {
	const is_alert = phase_of(alert_state(state)) !== undefined

	return is_prelude(state) || is_alert || is_contact(state) || is_talking(state)
}

// The alert overflows: every section below the area pulses red and the header shouts.
function alert_overflow(codec: Codec, paint: Paint, now: Phase | undefined): void {
	if (now?.label !== 'ALERT') return
	alert_pulse(codec, paint)
	alert_header(codec, paint.grid, paint.s.notice.age)
}

// The whole screen flashes as the ALERT starts and the notice peaks; "!" and "?" blink beside
// their rows, the notice's from the ALERT's start (the prelude's "!" before it).
function flashes(codec: Codec, paint: Paint): void {
	const { grid, s } = paint

	if (s.notice.age >= 0) {
		start_flash(grid, s, START_FLASH)
		mark(grid, s.notice, codec.alert_mark)
	}

	peak_flash(grid, s, PEAK_FLASH)
	mark(grid, s.row, codec.query_mark)
}

// The board at `paint`, its notice counted from the ALERT's start (`alert_state`).
function metal_gear(codec: Codec, paint: Paint): void {
	const { grid, s, tick } = paint
	const now = phase_of(s)

	notice_trace(grid, s, TRACE_COLOR)
	if (now) alert_wave(codec.layout, grid, now, tick + s.time - s.tick)
	metal_gear_area(codec, paint, now)
	idle_sweep(codec, paint)
	alert_overflow(codec, paint, now)
	flashes(codec, paint)
}

// Whether the board moves between ticks at `state`: an alert phase's wave (and EVASION's guards with
// it), the link's bar while the new lane's row types, the idle sweep.
function is_moving(codec: Codec, state: ThemeState): boolean {
	const is_linking = is_contact(state) && state.row.is_typing
	const is_alert = phase_of(alert_state(state)) !== undefined

	return is_alert || is_linking || is_idle_sweeping(codec, state)
}

// The codec's subtitles and the game's own text are written in mixed case; only its HUD labels
// (ALERT, LIFE, PTT) are capitals, and those are this theme's own drawings.
function theme(api: ThemeApi): ThemeModule {
	const codec = run_board_theme_codec_context.codec_of(api)

	return {
		name: 'METAL GEAR',
		capitals: false,
		spinner: SPINNER,
		notes: NOTES,
		colors: COLORS,
		opening: opening_of(codec),
		ending: over_of(codec),
		draw: (grid, state, tick) => {
			metal_gear(codec, { grid, s: alert_state(state), tick })
			prelude(grid, state, codec.alert_mark)
		},
		playing: is_playing,
		moving: (state) => is_moving(codec, state),
		peak_ticks: PEAK,
		notice_typed_from: TYPED_FROM,
		lasts: { n: LASTS },
	}
}

const run_board_theme_codec = { theme }

export { run_board_theme_codec }
