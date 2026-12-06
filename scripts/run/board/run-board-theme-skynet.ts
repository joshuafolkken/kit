import { run_board_theme_host_flash } from './run-board-theme-host-flash'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import type { ThemeApi, ThemeModule, ThemeState } from './run-board-theme-host-types'
import { run_board_theme_skynet_acquire } from './run-board-theme-skynet-acquire'
import { run_board_theme_skynet_data, type SkynetDraw } from './run-board-theme-skynet-data'
import { run_board_theme_skynet_ending } from './run-board-theme-skynet-ending'
import { run_board_theme_skynet_hud } from './run-board-theme-skynet-hud'
import { run_board_theme_skynet_listing } from './run-board-theme-skynet-listing'
import { run_board_theme_skynet_opening } from './run-board-theme-skynet-opening'
import { run_board_theme_skynet_reroute } from './run-board-theme-skynet-reroute'
import { run_board_theme_skynet_threat } from './run-board-theme-skynet-threat'
import { run_board_theme_skynet_vignette } from './run-board-theme-skynet-vignette'
import { run_board_theme_skynet_vision } from './run-board-theme-skynet-vision'

// The TERMINATOR theme (joshuafolkken/kit#8917), ported from the confirmed theme demo
// (`fixed-v21-theme-demo.mjs`, theme key 6).
// Idle: the HUD rescans, a reticle hops lane to lane, the listing ticks, a scan band rolls down.
// PROGRESS: reticle and beam on the line; the panel's HUD and listing race.
// ROW: target acquisition takes the area — the lane's number framed, three listings racing.
// NOTICE: the screen flashes, a crosshair spans the whole screen and closes on the notice, the red
// vision pulses, the area fills with listings, the header carries the HUD; then POSSIBLE RESPONSE.

const { notice_trace, peak_flash, start_flash } = run_board_theme_host_flash
const { put_level } = run_board_theme_host_grid
const { LINGER, NOTICE_END, TRACE_ON, active } = run_board_theme_host_state
const { acquisition } = run_board_theme_skynet_acquire
const { skynet_ending } = run_board_theme_skynet_ending
const { INKS, WHITE_RGB, theme_colors, theme_notes } = run_board_theme_skynet_data
const { idle_reticle, is_engaged, panel_hud, panel_listing, reticle_lane, target } =
	run_board_theme_skynet_hud
const { is_racing_on } = run_board_theme_skynet_listing
const { skynet_opening } = run_board_theme_skynet_opening
const { skynet_reroute } = run_board_theme_skynet_reroute
// The opening's versions: the first reboot, and the reboot with the circuit panel.
const OPENINGS = { reboot: skynet_opening, reroute: skynet_reroute }
const { after_next, threat_header, threat_screen } = run_board_theme_skynet_threat
const { crosshair } = run_board_theme_skynet_vision
const { vignettes } = run_board_theme_skynet_vignette

// ROW's screen holds 24 ticks after the lane types.
const ROW_TAIL = 24

// Neither screen up: the threat level, the panel's listing and its HUD.
function panel_area(draw: SkynetDraw, lane: string): void {
	const { api, grid, s } = draw
	// This theme's own level, where the wargames frame had its DEFCON scale.
	const text = s.busy ? ' THREAT: LOW' : ' THREAT: NONE'

	put_level(grid, api.layout.level_spot, text, s.busy ? INKS.INK : INKS.PINK)
	panel_listing(draw)
	panel_hud(draw, lane)
}

// The threat screen is up through a notice, the acquisition while a lane types and a moment after.
function is_threat(state: ThemeState): boolean {
	return active(state.notice, NOTICE_END)
}

function is_acquiring(state: ThemeState): boolean {
	return active(state.row, ROW_TAIL + LINGER)
}

// Whether an event plays: either screen up, or the panel's HUD engaged.
function is_playing(state: ThemeState): boolean {
	return is_threat(state) || is_acquiring(state) || is_engaged(state)
}

function terminator_area(draw: SkynetDraw, lane: string): void {
	const { s } = draw

	if (is_threat(s)) {
		threat_screen(draw)

		return
	}

	if (is_acquiring(s)) {
		acquisition(draw)

		return
	}

	panel_area(draw, lane)
}

function terminator(draw: SkynetDraw): void {
	const { api, grid, s, tick } = draw

	notice_trace(grid, s, WHITE_RGB)
	idle_reticle(draw)
	terminator_area(draw, reticle_lane(api, tick))
	if (active(s.notice, TRACE_ON)) threat_header(draw)

	for (const typed of s.all) target(draw, typed)

	crosshair(draw)
	start_flash(grid, s, INKS.FLASH)
	peak_flash(grid, s, INKS.FLASH)
}

// The machine's vision prints everything in capitals; it reboots to open, the picture tube switches
// it off.
function theme(api: ThemeApi): ThemeModule {
	return {
		name: 'TERMINATOR',
		board: 'josh-skynet',
		capitals: true,
		spinner: '▖▘▝▗',
		notes: theme_notes,
		colors: theme_colors,
		background: vignettes(api.layout),
		// The film's reboot, its panel a circuit board (`OPENINGS.reroute`); the first reboot, kept whole:
		// `OPENINGS.reboot` (the same `OPENING_CUES` in `run-board-sound-palettes-skynet.ts`); the shared
		// picture tube it replaced: `opening: api.tube_on,`.
		opening: OPENINGS.reroute(api.layout),
		// The film's shutdown on its own time table; the shared picture tube it replaced:
		// `ending: api.tube_off,`.
		ending: skynet_ending(api.layout),
		draw: (grid, state, tick) => {
			terminator({ api, grid, s: state, tick })
		},
		playing: is_playing,
		// While anything types, its beam sweeps between ticks — a NOTICE's crosshair and pulse with it — and
		// the listings race past their lines one at a time, from the tick before the typing starts.
		moving: (state) => is_racing_on({ api, s: state }),
		next_change: (state) => (is_threat(state) ? after_next({ api, s: state }) : Infinity),
	}
}

const run_board_theme_skynet = { theme }

export { run_board_theme_skynet }
