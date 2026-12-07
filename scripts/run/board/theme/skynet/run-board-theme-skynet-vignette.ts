import { run_board_theme_host_frame } from '#scripts/run/board/theme/host/run-board-theme-host-frame'
import type {
	ThemeLayout,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_skynet_vision } from './run-board-theme-skynet-vision'

// The TERMINATOR theme's red vision worked out once a frame (joshuafolkken/kit#8917): the host asks
// for every cell's background each frame, yet a cell's colour depends on its place only through its
// reach, so a row's cells sharing a reach share one colour, worked out once.
// The vision rounds its own wash to the steps smoothness off draws, smoothness on too: unrounded, every
// cell's colour changes every frame the red pulses — three times the bytes and ten times the styles
// for a difference of at most 3 of 255. Smoothness off draws the same as before; the motion stays.

const { stepped } = run_board_theme_host_frame
const { pulse_of, shade, squared_reach, vignette, vision_row } = run_board_theme_skynet_vision

// `vignette` at one cell, as the host's `background` reads it.
type Vignette = (x: number, y: number, tick: number, state: ThemeState) => string

// One row of a frame: its share of the vision and its colours, by reach.
interface ShadedRow {
	row: ReturnType<typeof vision_row>
	shades: Array<string | undefined>
}

// The place-only part for one size: every reach a column or a row has, in ascending order, and each
// column's and row's place in it — the larger place of a cell's column and row is its reach's.
// Then one frame's rows: all `vignette` reads besides the cell is the layout's size, the tick, the
// continuous time and whether a notice types, so they key the frame.
interface VignetteTable {
	w: number
	h: number
	reaches: Array<number>
	across: Array<number>
	down: Array<number>
	tick: number
	time: number
	is_typing: boolean
	pulse: number
	rows: Array<ShadedRow | undefined>
}

function reaches_of(size: number): Array<number> {
	return Array.from({ length: size }, (_, at) => squared_reach(at, size))
}

// Work the reaches out again when the screen's size changed.
function fit_size(table: VignetteTable, layout: ThemeLayout): void {
	const { w, h } = layout

	if (table.w === w && table.h === h) return
	const across = reaches_of(w)
	const down = reaches_of(h)
	const reaches = [...new Set([...across, ...down])].toSorted((left, right) => left - right)
	const place = new Map(reaches.map((reach, index) => [reach, index]))

	Object.assign(table, { w, h, reaches, rows: [] })
	Object.assign(table, { across: across.map((reach) => place.get(reach) ?? 0) })
	Object.assign(table, { down: down.map((reach) => place.get(reach) ?? 0) })
}

// Start a new frame's rows when the tick, the time or the typing changed.
function fit_frame(table: VignetteTable, tick: number, state: ThemeState): void {
	const { time, notice } = state
	const { is_typing } = notice

	if (table.tick === tick && table.time === time && table.is_typing === is_typing) return
	Object.assign(table, { tick, time, is_typing, pulse: pulse_of(state), rows: [] })
}

function shaded_row(table: VignetteTable, layout: ThemeLayout, y: number): ShadedRow {
	const kept = table.rows[y] ?? { row: vision_row(layout, y, table.tick), shades: [] }

	table.rows[y] = kept

	return kept
}

// The colour at a cell of row `y` whose reach has place `place`.
function shade_at(table: VignetteTable, layout: ThemeLayout, y: number, place: number): string {
	const { row, shades } = shaded_row(table, layout, y)
	// `stepped` keeps one string per colour, so cells whose colours round alike share it.
	const kept = shades[place] ?? stepped(shade(row, table.reaches[place] ?? 0, table.pulse))

	shades[place] = kept

	return kept
}

// `vignette` for `layout`, each row's share worked out once a frame and each colour once a row; a cell
// outside the layout is worked out alone.
function vignettes(layout: ThemeLayout): Vignette {
	const table: VignetteTable = {
		w: -1,
		h: -1,
		reaches: [],
		across: [],
		down: [],
		tick: -1,
		time: -1,
		is_typing: false,
		pulse: 1,
		rows: [],
	}

	return function shaded(x: number, y: number, tick: number, state: ThemeState): string {
		fit_size(table, layout)
		fit_frame(table, tick, state)
		const across = table.across[x]
		const down = table.down[y]

		if (across === undefined || down === undefined) {
			return stepped(vignette(layout, { y, x }, tick, state))
		}

		return shade_at(table, layout, y, Math.max(across, down))
	}
}

const run_board_theme_skynet_vignette = { vignettes }

export type { Vignette }
export { run_board_theme_skynet_vignette }
