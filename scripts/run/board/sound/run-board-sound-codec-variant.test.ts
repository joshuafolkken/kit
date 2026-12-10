import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'

// The codec's sound variant: its first from `JOSH_BOARD_CODEC_SOUND`, `1` where unset or naming none,
// and `r` stepping it through 1 and 2 and back.

const { FIRST_VARIANT, VARIANT_ENV, VARIANT_STOPS, step_variant, variant, variant_of } =
	run_board_sound_codec_variant

afterEach(() => {
	vi.unstubAllEnvs()
	while (variant() !== FIRST_VARIANT) step_variant()
})

describe('run_board_sound_codec_variant.variant_of', () => {
	it('starts on the variant the environment names, the first where it names none', () => {
		expect(
			[
				{ [VARIANT_ENV]: '2' },
				{ [VARIANT_ENV]: '3' },
				{ [VARIANT_ENV]: '4' },
				{ [VARIANT_ENV]: '5' },
				{},
			].map((environment) => variant_of(environment)),
		).toStrictEqual(['2', '3', '4', '1', '1'])
	})

	it('starts the run on JOSH_BOARD_CODEC_SOUND', async () => {
		vi.stubEnv(VARIANT_ENV, '2')
		vi.resetModules()
		const module = await import('./run-board-sound-codec-variant')

		expect(module.run_board_sound_codec_variant.variant()).toBe('2')
	})
})

describe('run_board_sound_codec_variant.step_variant', () => {
	it('steps 1 to 2 to 3 to 4 and back to 1', () => {
		expect(VARIANT_STOPS).toStrictEqual(['1', '2', '3', '4'])
		expect(variant()).toBe('1')
		step_variant()
		expect(variant()).toBe('2')
		step_variant()
		expect(variant()).toBe('3')
		step_variant()
		expect(variant()).toBe('4')
		step_variant()
		expect(variant()).toBe('1')
	})
})

describe('run_board_sound_codec_variant.within', () => {
	it('puts a named variant in force for the call alone, a name of none keeping the one in force', () => {
		const { within } = run_board_sound_codec_variant

		expect([within('2', variant), within('5', variant), within(undefined, variant)]).toStrictEqual([
			'2',
			'1',
			'1',
		])
		const failure = new Error('render failed')

		expect(() =>
			within('2', () => {
				throw failure
			}),
		).toThrow(failure)
		expect(variant()).toBe('1')
	})
})
