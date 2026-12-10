import { afterEach, describe, expect, it } from 'vitest'
import { run_board_demo_keys } from './run-board-demo-keys'
import { run_board_demo_switches } from './run-board-demo-switches'
import { run_board_frame_pace } from './run-board-frame-pace'
import { run_board_sound_codec_variant } from './sound/run-board-sound-codec-variant'
import { run_board_theme_run } from './theme/run-board-theme-run'

// Demo mode's switches: `f` turns the effects' motion between ticks off and on, `c` steps the frame
// ceiling through the configured one, 60 and 20, and back; `r` steps the codec's sound variant.

const { CEILING_KEY, SMOOTH_KEY, SOUND_KEY } = run_board_demo_keys
const { FIRST_VARIANT, step_variant, variant } = run_board_sound_codec_variant
const { ceiling_stops, is_switched_ceiling, max_fps, next_ceiling, switch_of } =
	run_board_demo_switches
const { MAX_FPS, set_max_fps } = run_board_frame_pace

afterEach(() => {
	set_max_fps()
	while (variant() !== FIRST_VARIANT) step_variant()
})

describe('run_board_demo_switches.ceiling_stops', () => {
	it('steps the configured ceiling first, then 60 and 20, each once', () => {
		expect(MAX_FPS).toBe(125)
		expect(ceiling_stops()).toStrictEqual([125, 60, 20])
	})
})

describe('run_board_demo_switches.next_ceiling', () => {
	it('steps to the next stop, back to the first after the last', () => {
		expect([125, 60, 20].map((fps) => next_ceiling(fps))).toStrictEqual([60, 20, 125])
	})

	it('steps a ceiling not among the stops to the first', () => {
		expect(next_ceiling(144)).toBe(125)
	})
})

describe('run_board_demo_switches.switch_of', () => {
	it('turns smoothness off and on with f', () => {
		const run = run_board_theme_run.run_of('wopr', () => undefined)

		switch_of(SMOOTH_KEY)?.(run)
		expect(run.is_smooth).toBe(false)
		switch_of(SMOOTH_KEY)?.(run)
		expect(run.is_smooth).toBe(true)
	})

	it('steps the ceiling in force with c, lit while it is off the configured one', () => {
		const run = run_board_theme_run.run_of('wopr', () => undefined)

		expect(is_switched_ceiling()).toBe(false)
		switch_of(CEILING_KEY)?.(run)
		expect([max_fps(), is_switched_ceiling()]).toStrictEqual([60, true])
		switch_of(CEILING_KEY)?.(run)
		switch_of(CEILING_KEY)?.(run)
		expect([max_fps(), is_switched_ceiling()]).toStrictEqual([MAX_FPS, false])
	})

	it('steps the codec sound variant with r on the codec alone', () => {
		const codec = run_board_theme_run.run_of('codec', () => undefined)
		const wopr = run_board_theme_run.run_of('wopr', () => undefined)

		switch_of(SOUND_KEY)?.(wopr)
		expect(variant()).toBe('1')
		switch_of(SOUND_KEY)?.(codec)
		expect(variant()).toBe('2')
		switch_of(SOUND_KEY)?.(codec)
		expect(variant()).toBe('1')
	})

	it('switches nothing for any other key', () => {
		expect(switch_of('x')).toBeUndefined()
	})
})
