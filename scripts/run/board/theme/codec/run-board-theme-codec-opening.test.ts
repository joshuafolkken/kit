import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_context } from './run-board-theme-codec-context'
import { run_board_theme_codec_data } from './run-board-theme-codec-data'
import { run_board_theme_codec_opening } from './run-board-theme-codec-opening'

// joshuafolkken/kit#8917: the METAL GEAR opening, a codec call coming in, on the user's call scene's
// tempo: the dial on its selects, PTT flashing as each ring starts.

const { MG_DIAL, MG_OPEN, frame_corners, mg_call_look, opening_of } = run_board_theme_codec_opening
const { HOST } = run_board_theme_host_fixture
const { TICK_MS, state_of } = run_board_theme_host_state
const { bg } = run_board_theme_host_grid
const { GREEN } = run_board_theme_codec_data
const IDLE = { notice: [], progress: [], row: [] }
const codec = run_board_theme_codec_context.codec_of(HOST.api)

describe('run_board_theme_codec_opening.mg_call_look', () => {
	it('blinks CALL as the meter rises, then holds PTT on 140.85', () => {
		expect(mg_call_look(MG_OPEN.call)).toMatchObject({ label: 'CALL', is_lit: true, level: 0 })
		expect(mg_call_look(MG_OPEN.call + 4)).toMatchObject({ label: 'CALL', is_lit: false, level: 1 })
		expect(mg_call_look(MG_OPEN.ptt - 1).level).toBe(10)
		expect(mg_call_look(MG_OPEN.ptt)).toMatchObject({ label: 'PTT', is_lit: true, freq: '140.85' })
	})

	it('dials in until the confirm and settles on 140.85 there', () => {
		const confirm_tick = Math.ceil(MG_DIAL.confirm.at_ms / TICK_MS)

		expect(mg_call_look(0).freq).not.toBe('140.85')
		expect(mg_call_look(confirm_tick).freq).toBe('140.85')
	})
})

describe('run_board_theme_codec_opening PTT flash', () => {
	const PTT_GREEN = bg(GREEN.bright)

	function is_flashed(tick: number): boolean {
		const grid = HOST.api.board.map((row) => [...row])

		opening_of(codec).draw(grid, tick, state_of(HOST.layout, IDLE, tick))

		return grid.flat().every(([, style]) => style.includes(PTT_GREEN))
	}

	it('flashes green as the call rings each time, at PTT and again at the second ring', () => {
		const flashes = [MG_OPEN.ptt, MG_OPEN.ptt + 2, MG_OPEN.ring, MG_OPEN.ring + 2]

		expect(flashes.map((tick) => is_flashed(tick))).toStrictEqual([true, true, true, true])
		expect([MG_OPEN.ptt + 1, MG_OPEN.ring + 1].map((tick) => is_flashed(tick))).toStrictEqual([
			false,
			false,
		])
	})
})

describe('run_board_theme_codec_opening.frame_corners', () => {
	it('opens from the codec out to the screen’s edges', () => {
		const { x, y } = codec.codec_at
		const first = frame_corners(codec, MG_OPEN.open - 1)
		const last = frame_corners(codec, MG_OPEN.close - 1)

		expect(first).toStrictEqual({ x0: x, y0: y, x1: x + 57, y1: y + 9 })
		expect(last).toStrictEqual({ x0: 0, y0: 0, x1: HOST.layout.w - 1, y1: HOST.layout.h - 1 })
	})
})

describe('run_board_theme_codec_opening.opening_of', () => {
	it('plays the card, then the call scene’s 8.2 seconds, and leaves the board alone at its end', () => {
		const opening = opening_of(codec)
		const grid = HOST.api.board.map((row) => [...row])

		opening.draw(grid, MG_OPEN.fade + 2, state_of(HOST.layout, IDLE, 0))

		expect(opening.ticks).toBe(MG_OPEN.call + 164)
		expect(grid).toStrictEqual(HOST.api.board)
	})

	it('moves between ticks while the dial steps, and not between the confirm and the frame opening', () => {
		const opening = opening_of(codec)

		function at(tick: number): boolean {
			return opening.moving?.(state_of(HOST.layout, IDLE, tick)) ?? false
		}

		expect([at(1), at(MG_OPEN.ptt), at(MG_OPEN.open)]).toStrictEqual([true, false, true])
	})
})
