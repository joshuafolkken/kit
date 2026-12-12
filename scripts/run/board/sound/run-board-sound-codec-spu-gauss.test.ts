import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_spu_gauss } from './run-board-sound-codec-spu-gauss'

// The SPU's Gaussian table by its properties: its size, its rise and the sum of each fraction's taps.

const { GAUSS } = run_board_sound_codec_spu_gauss

describe('run_board_sound_codec_spu_gauss GAUSS', () => {
	it('has 512 entries rising to the middle of the window', () => {
		expect(GAUSS).toHaveLength(512)
		expect(GAUSS.every((weight, index) => index === 0 || weight >= (GAUSS[index - 1] ?? 0))).toBe(
			true,
		)
	})

	it('weighs every fraction by four entries summing to about 0x8000', () => {
		const sums = Array.from(
			{ length: 256 },
			(_, fraction) =>
				(GAUSS[255 - fraction] ?? 0) +
				(GAUSS[511 - fraction] ?? 0) +
				(GAUSS[256 + fraction] ?? 0) +
				(GAUSS[fraction] ?? 0),
		)

		expect(Math.min(...sums)).toBe(0x7f_7f)
		expect(Math.max(...sums)).toBe(0x7f_81)
	})
})
