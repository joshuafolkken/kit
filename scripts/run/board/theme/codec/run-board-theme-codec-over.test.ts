import { run_board_sound_codec_variant } from '#scripts/run/board/sound/run-board-sound-codec-variant'
import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_context } from './run-board-theme-codec-context'
import { run_board_theme_codec_over } from './run-board-theme-codec-over'

// The codec theme's LINK LOST ending: the picture darkening, the title built and underlined, the menu
// with CALLBACK lit, the fade to black.

const { MG_OVER, along, over_of, over_times, over_times_of } = run_board_theme_codec_over
const { FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT, within } = run_board_sound_codec_variant
const { HOST } = run_board_theme_host_fixture
const { state_of } = run_board_theme_host_state
const IDLE = { notice: [], progress: [], row: [] }
const codec = run_board_theme_codec_context.codec_of(HOST.api)
const over = over_of(codec)
const KNOTS = [[10, 2] as const, [20, 4] as const]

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

describe('run_board_theme_codec_over.over_times_of', () => {
	it.each([
		[FIRST_VARIANT, { bang: 107, fade: 109, black: 149, ticks: 163, shot_ms: 5350 }],
		[SECOND_VARIANT, { bang: 98, fade: 100, black: 140, ticks: 154, shot_ms: 5350 }],
		[THIRD_VARIANT, { bang: 107, fade: 109, black: 149, ticks: 154 }],
	])('times sound slot %s’s ENDING from the shot on', (slot, times) => {
		expect(over_times_of(slot)).toMatchObject(times)
	})

	it('puts JOSH_2 before the shot in every slot, and SOUND 1’s ENDING where a slot names none', () => {
		const slots = [FIRST_VARIANT, SECOND_VARIANT, THIRD_VARIANT].map((slot) => over_times_of(slot))

		expect(slots.every(({ josh_2_ms, shot_ms }) => josh_2_ms < shot_ms)).toBe(true)
		expect(over_times_of('none')).toBe(over_times_of(FIRST_VARIANT))
	})
})

describe('run_board_theme_codec_over.over_of', () => {
	it('runs the slot in force’s ticks, moving while the lines fly and from CALLBACK’s light to black', () => {
		const { black, ticks } = over_times()
		const moments = [MG_OVER.drawn, MG_OVER.lined, MG_OVER.rise, black]
		const moving = moments.map((tick) => over.moving?.(state_of(HOST.layout, IDLE, tick)))

		expect(over.ticks).toBe(ticks)
		expect(moving).toStrictEqual([true, false, true, false])
	})

	it('reads its length from the slot in force each time', () => {
		expect(within(SECOND_VARIANT, () => over.ticks)).toBe(over_times_of(SECOND_VARIANT).ticks)
		expect(within(FIRST_VARIANT, () => over.ticks)).toBe(over_times_of(FIRST_VARIANT).ticks)
	})

	it('leaves the board as it is before the picture darkens', () => {
		expect(drawn(0)).toBe(drawn(-1))
	})

	it('shows LINK LOST’s menu once it comes up, and nothing of it once black', () => {
		expect(drawn(MG_OVER.lit)).toContain('CALLBACK')
		expect(drawn(MG_OVER.lit)).toContain('HANG UP')
		expect(drawn(over_times().black)).not.toContain('CALLBACK')
	})
})
