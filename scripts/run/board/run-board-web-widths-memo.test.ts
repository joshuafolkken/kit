import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { run_board_web_widths } from './run-board-web-widths'

// What the served board's width provider keeps of its measures: each grapheme is measured, and each
// joining decided, once — until `MEASURES_KEPT` of them are held, when all are let go and measured anew.

const { measure } = vi.hoisted(() => ({ measure: vi.fn<(text: string) => number>() }))

vi.mock('string-width', async (import_original) => {
	const original = await import_original<{ default: (text: string) => number }>()

	measure.mockImplementation((text) => original.default(text))

	return { default: measure }
})

const KEPT = 10_000
const FIRST_IDEOGRAPH = 0x4e_00
const LETTER = 0x61
const COMBINING_ACUTE = 0x3_01
const NOTHING_BEFORE = 0

type Provider = typeof run_board_web_widths.PROVIDER

function ideograph(index: number): number {
	return FIRST_IDEOGRAPH + index
}

// A provider of its own module, nothing measured yet.
async function fresh_provider(): Promise<Provider> {
	vi.resetModules()
	const module = await import('./run-board-web-widths')

	return module.run_board_web_widths.PROVIDER
}

function times_measured(text: string): number {
	return measure.mock.calls.filter(([measured]) => measured === text).length
}

beforeEach(() => {
	measure.mockClear()
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_web_widths — measures kept', () => {
	it('measures a grapheme once, whatever is before it, and gives it the same width again', async () => {
		const provider = await fresh_provider()
		const letter = provider.charProperties(LETTER, NOTHING_BEFORE)
		const drawn = [NOTHING_BEFORE, letter, letter].map((preceding) =>
			provider.charProperties(FIRST_IDEOGRAPH, preceding),
		)

		expect(new Set(drawn).size).toBe(1)
		expect(provider.wcwidth(FIRST_IDEOGRAPH)).toBe(2)
		expect(times_measured('一')).toBe(1)
	})

	it('measures a longer grapheme once and gives it the same properties again', async () => {
		const provider = await fresh_provider()
		const letter = provider.charProperties(LETTER, NOTHING_BEFORE)
		const first = provider.charProperties(COMBINING_ACUTE, letter)

		expect(provider.charProperties(COMBINING_ACUTE, letter)).toBe(first)
		expect(times_measured('á')).toBe(1)
	})

	it('decides once whether two code points are one grapheme, when they are and when they are not', async () => {
		const provider = await fresh_provider()
		const segment = vi.spyOn(Intl.Segmenter.prototype, 'segment')
		const letter = provider.charProperties(LETTER, NOTHING_BEFORE)

		// `string-width` segments a text too: given its width here, only the joinings are counted.
		measure.mockReturnValueOnce(1)

		for (const code_point of [LETTER, COMBINING_ACUTE, LETTER, COMBINING_ACUTE]) {
			provider.charProperties(code_point, letter)
		}

		expect(segment.mock.calls).toStrictEqual([['aa'], ['á']])
	})
})

describe('run_board_web_widths — measures past the cap', () => {
	it('lets every width go at the 10,001st, then measures one anew to the same width', async () => {
		const provider = await fresh_provider()
		const past_cap = ideograph(KEPT)

		for (let index = 0; index < KEPT; index += 1) provider.wcwidth(ideograph(index))
		provider.wcwidth(FIRST_IDEOGRAPH)
		expect(times_measured('一')).toBe(1)

		provider.wcwidth(past_cap)
		expect(provider.wcwidth(FIRST_IDEOGRAPH)).toBe(2)
		provider.wcwidth(past_cap)

		expect(times_measured('一')).toBe(2)
		expect(times_measured(String.fromCodePoint(past_cap))).toBe(1)
	})

	it('lets every joining go at the 10,001st, then decides one anew the same way', async () => {
		const provider = await fresh_provider()
		const segment = vi.spyOn(Intl.Segmenter.prototype, 'segment')
		const letter = provider.charProperties(LETTER, NOTHING_BEFORE)
		const first = provider.charProperties(FIRST_IDEOGRAPH, letter)

		for (let index = 0; index < KEPT; index += 1) provider.charProperties(ideograph(index), letter)
		expect(segment).toHaveBeenCalledTimes(KEPT)

		provider.charProperties(ideograph(KEPT), letter)
		expect(provider.charProperties(FIRST_IDEOGRAPH, letter)).toBe(first)

		expect(segment).toHaveBeenCalledTimes(KEPT + 2)
	})
})
