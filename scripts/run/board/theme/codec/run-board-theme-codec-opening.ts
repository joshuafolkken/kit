import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_parts } from '#scripts/run/board/theme/host/run-board-theme-host-parts'
import type {
	Corners,
	Grid,
	ThemePart,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_codec_call } from './run-board-theme-codec-call'
import { run_board_theme_codec_context, type Codec } from './run-board-theme-codec-context'
import { run_board_theme_codec_data } from './run-board-theme-codec-data'
import { run_board_theme_codec_ending } from './run-board-theme-codec-ending'
import { run_board_theme_codec_unit, type UnitLook } from './run-board-theme-codec-unit'

// The codec theme's opening (joshuafolkken/kit#8917), ported from the confirmed theme demo: a codec
// call comes in on an empty screen — CALL blinks, the frequency dials in and locks on 140.85, the
// stepped meter rises; PTT is pressed (a green flash) and the voice jumps; the codec's frame opens
// from the centre out to the screen's edges with the board dim behind it; the codec closes to a
// line; then a radar sweep runs in from the radar's side and leaves the board at full brightness
// behind it, and the frame goes out.

const { BOLD, bg, dimmed, fg, rect_frame, restyle } = run_board_theme_host_grid
const { eased } = run_board_theme_host_parts
const { CODEC } = run_board_theme_codec_context
const { GREEN, freq_at } = run_board_theme_codec_data
const { codec_freq, talking_level } = run_board_theme_codec_call
const { static_row } = run_board_theme_codec_ending
const { BLANK, MG_DIM, MG_LINE, codec_unit, codec_window, screen_frame } =
	run_board_theme_codec_unit

// The frame opens and the codec closes once the call coming in has rung out; the line holds while the
// codec calls out and the static hisses, and the sweep starts on the codec's opening whine
// (`run-board-sound-palettes-codec.ts`). The codec closes to the line by `line`, eight ticks as it
// always has, however long the line holds after.
const MG_OPEN = { ptt: 40, open: 71, close: 101, line: 109, sweep: 161, fade: 189, ticks: 201 }
const CALL = { blink: 8, lit: 4, rise: 3, full: 10, dial_from: 6 }
const SWEEP = { tail: 2, w: 3 }
const WINDOW_HALF = 5
const FLASH_GAP = 2
const HALF = 2
// The static burst: as long as the closing sound's, over the middle row and one either side.
const BURST = { ticks: 6, rows: 1, share: 0.6 }
const PTT_FLASH = `${fg('20;40;25')}${BOLD}${bg(GREEN.bright)}`

// The frame's corners at `time`, eased out from the codec's to the screen's a cell at a time.
function frame_corners(codec: Codec, time: number): Corners {
	const { w, h } = codec.layout
	const { x, y } = codec.codec_at
	const share = eased((time - MG_OPEN.open + 1) / (MG_OPEN.close - MG_OPEN.open))

	return {
		x0: Math.round(x * (1 - share)),
		x1: Math.round(x + CODEC.w - 1 + share * (w - x - CODEC.w)),
		y0: Math.round(y * (1 - share)),
		y1: Math.round(y + CODEC.h - 1 + share * (h - y - CODEC.h)),
	}
}

function outside_row(row: Grid[number], x0: number, x1: number): void {
	for (let x = 0; x < row.length; x++) if (x < x0 || x > x1) row[x] = BLANK
}

// The frame opens on the board, dim inside it and blank outside.
function mg_frame_open(codec: Codec, grid: Grid, time: number): void {
	const corners = frame_corners(codec, time)

	dimmed(grid, MG_DIM)

	for (let y = 0; y < codec.layout.h; y++) {
		const row = grid[y]

		if (!row || y < corners.y0 || y > corners.y1) codec.api.blank_row(grid, y)
		else outside_row(row, corners.x0, corners.x1)
	}

	rect_frame(grid, corners, MG_LINE)
}

// The sweep line's column at `time`: a tick's cells passed one at a time across it.
function sweep_x(codec: Codec, time: number): number {
	const { edge } = codec.layout
	const speed = Math.ceil((edge + SWEEP.w) / (MG_OPEN.fade - MG_OPEN.sweep - SWEEP.tail))

	return edge - Math.floor((time - MG_OPEN.sweep) * speed)
}

// The radar's sweep, from the board's right edge (the radar's side) to the left: the board is dim
// left of the line and itself behind it, where it has passed.
function mg_sweep(codec: Codec, grid: Grid, time: number): void {
	const sx = sweep_x(codec, time)

	restyle(
		grid,
		([ch], x) => ch !== ' ' && x < sx,
		() => MG_DIM,
	)
	restyle(
		grid,
		([ch], x) => ch !== ' ' && x >= sx && x < sx + SWEEP.w,
		(x) => `${fg(x === sx ? GREEN.glow : '170;240;185')}${BOLD}`,
	)
	for (const row of grid) if (row[sx]?.[0] === ' ') row[sx] = ['│', MG_LINE]
	screen_frame(codec, grid, MG_LINE)
}

function mg_backdrop(codec: Codec, grid: Grid, time: number): void {
	const tick = Math.floor(time)

	if (tick < MG_OPEN.open) codec.api.blank_screen(grid)
	else if (tick < MG_OPEN.sweep) mg_frame_open(codec, grid, time)
	else if (tick < MG_OPEN.fade) mg_sweep(codec, grid, time)
	else screen_frame(codec, grid, MG_DIM)
}

function mg_call_look(tick: number): UnitLook {
	if (tick >= MG_OPEN.ptt) {
		return { label: 'PTT', is_lit: true, level: talking_level(tick), freq: freq_at(0) }
	}

	return {
		label: 'CALL',
		is_lit: tick % CALL.blink < CALL.lit,
		level: Math.min(CALL.full, Math.floor(tick / CALL.rise)),
		freq: codec_freq({ index: 0, age: tick - CALL.dial_from }, tick),
	}
}

// The codec closes to a line by `line`, a row either side at a time from the tick before it starts
// on, the line held to the sweep.
function call_closing(codec: Codec, grid: Grid, under: Grid, time: number): void {
	const closed = Math.min(1, (time - MG_OPEN.close + 1) / (MG_OPEN.line - MG_OPEN.close))
	const half = Math.round(WINDOW_HALF * (1 - closed))

	if (half < WINDOW_HALF) codec_window(codec, grid, under, half)
}

// The codec closing's static burst (`run-board-sound-palettes-codec.ts`): as it closes, the codec's
// middle rows break up into the ending's static, inside the codec's width only.
function static_band(codec: Codec, row: Grid[number], y: number, tick: number): void {
	const { x } = codec.codec_at
	const band = row.slice(x, x + CODEC.w)

	static_row(band, y, tick, BURST.share)
	row.splice(x, band.length, ...band)
}

function close_static(codec: Codec, grid: Grid, tick: number): void {
	if (tick < MG_OPEN.close || tick >= MG_OPEN.close + BURST.ticks) return
	const mid = codec.codec_at.y + Math.floor(CODEC.h / HALF)

	for (let y = mid - BURST.rows; y <= mid + BURST.rows; y++) {
		const row = grid[y]

		if (row) static_band(codec, row, y, tick)
	}
}

// PTT pressed: the whole screen flashes green twice.
function ptt_flash(grid: Grid, tick: number): void {
	if (tick !== MG_OPEN.ptt && tick !== MG_OPEN.ptt + FLASH_GAP) return
	restyle(
		grid,
		() => true,
		() => PTT_FLASH,
	)
}

// The opening `time` ticks in: the motions run on between ticks, the patterns keep to the tick.
function opening_draw(codec: Codec, grid: Grid, time: number): void {
	const tick = Math.floor(time)

	if (tick >= MG_OPEN.fade + SWEEP.tail) return
	mg_backdrop(codec, grid, time)
	if (tick >= MG_OPEN.sweep) return
	const under = grid.map((row) => [...row])

	codec_unit(codec, grid, mg_call_look(tick))
	if (tick >= MG_OPEN.close - 1) call_closing(codec, grid, under, time)
	close_static(codec, grid, tick)
	ptt_flash(grid, tick)
}

// Whether the opening moves between ticks at `tick`: the frame opening, the codec closing, and the
// sweep while its line is on the screen.
function is_opening_moving(codec: Codec, tick: number): boolean {
	if (tick >= MG_OPEN.sweep) return tick < MG_OPEN.fade && sweep_x(codec, tick) + SWEEP.w > 0

	return tick >= MG_OPEN.open && tick < MG_OPEN.line - 1
}

function opening_of(codec: Codec): ThemePart {
	return {
		ticks: MG_OPEN.ticks,
		note: 'a codec call: CALL blinks, 140.85 dials in, PTT — the frame opens on the board, the codec closes, a radar sweep brings the board up',
		draw: (grid, tick, state) => {
			opening_draw(codec, grid, tick + state.time - state.tick)
		},
		moving: (state) => is_opening_moving(codec, state.tick),
	}
}

const run_board_theme_codec_opening = { MG_OPEN, frame_corners, mg_call_look, opening_of }

export { run_board_theme_codec_opening }
