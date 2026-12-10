import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_codec_context } from './run-board-theme-codec-context'
import { run_board_theme_codec_over } from './run-board-theme-codec-over'

// The codec theme's LINK LOST ending: the picture darkening, the title built and underlined, the menu
// with CALLBACK lit, the fade to black; the previous ending kept under `JOSH_BOARD_CODEC_ENDING`.

const { MG_OVER, along, is_sign_off, over_of } = run_board_theme_codec_over
const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state
const IDLE = { notice: [], progress: [], row: [] }
const codec = run_board_theme_codec_context.codec_of(HOST.api)
const over = over_of(codec)
const KNOTS = [[10, 2] as const, [20, 4] as const]

afterEach(() => {
	vi.unstubAllEnvs()
})

function drawn(tick: number): string {
	const grid = HOST.api.board.map((row) => [...row])

	over.draw(grid, tick, state_of(HOST.layout, IDLE, tick))

	return grid.map((row) => row.map(([ch]) => ch).join('')).join('\n')
}

describe('run_board_theme_codec_over.along', () => {
	it('holds the first value before it, the last after it, and runs straight between', () => {
		expect([0, 10, 15, 20, 30].map((time) => along(KNOTS, time))).toStrictEqual([2, 2, 3, 4, 4])
	})
})

describe('run_board_theme_codec_over.is_sign_off', () => {
	it('plays the link lost unless signoff is asked for', () => {
		expect(is_sign_off()).toBe(false)
		vi.stubEnv('JOSH_BOARD_CODEC_ENDING', 'signoff')
		expect(is_sign_off()).toBe(true)
	})
})

describe('run_board_theme_codec_over.over_of', () => {
	it('runs the scene’s ticks, moving while the lines fly and from CALLBACK’s light to black', () => {
		const ticks = [MG_OVER.drawn, MG_OVER.lined, MG_OVER.rise, MG_OVER.black]
		const moving = ticks.map((tick) => over.moving?.(state_of(HOST.layout, IDLE, tick)))

		expect(over.ticks).toBe(MG_OVER.ticks)
		expect(moving).toStrictEqual([true, false, true, false])
	})

	it('leaves the board as it is before the picture darkens', () => {
		expect(drawn(0)).toBe(drawn(-1))
	})

	it('shows LINK LOST’s menu once it comes up, and nothing of it once black', () => {
		expect(drawn(MG_OVER.lit)).toContain('CALLBACK')
		expect(drawn(MG_OVER.lit)).toContain('HANG UP')
		expect(drawn(MG_OVER.black)).not.toContain('CALLBACK')
	})
})
