import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_psg, type Chip } from './run-board-sound-codec-psg'

// The MSX's PSG has three channels and its noise takes one of them: a chip holds at most two tones.

const { TICK_CHIP, TRILL_CHIP, render } = run_board_sound_codec_psg
const CHIPS = [TICK_CHIP, TRILL_CHIP]
const CHANNELS = 3

describe('run_board_sound_codec_psg', () => {
	it('refuses a chip with more tones than the channels beside its noise', () => {
		const crowded: Chip = { ...TICK_CHIP, tones: [...TICK_CHIP.tones, ...TICK_CHIP.tones] }

		expect(() => render(crowded)).toThrow(`the PSG has ${String(CHANNELS)} channels`)
	})

	it('plays every MSX cue within the three channels', () => {
		for (const chip of CHIPS) {
			expect(chip.tones.length + 1).toBeLessThanOrEqual(CHANNELS)
			expect(render(chip).length).toBeGreaterThan(0)
		}
	})
})
