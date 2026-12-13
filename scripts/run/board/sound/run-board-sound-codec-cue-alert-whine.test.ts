import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_alert_whine } from './run-board-sound-codec-cue-alert-whine'

// The cue's chip notes: three keys, evenly apart, each gliding up to the pitch it holds.

const { ALERT_WHINE_CHIP } = run_board_sound_codec_cue_alert_whine

describe('run_board_sound_codec_cue_alert_whine', () => {
	it('keys three notes, evenly apart', () => {
		const starts = ALERT_WHINE_CHIP.map(({ note }) => note.at ?? 0)
		const gaps = starts.slice(1).map((start, index) => start - (starts[index] ?? 0))

		expect(starts).toHaveLength(3)
		expect(new Set(gaps).size).toBe(1)
	})

	it('glides each key up to its held pitch', () => {
		const glides = ALERT_WHINE_CHIP.map(({ note }) => (note.speed ?? []).map(([, speed]) => speed))

		for (const speeds of glides) {
			expect(speeds[0]).toBeLessThan(1)
			expect(speeds.at(-1)).toBe(1)
		}
	})

	it('lets the last key ring longest', () => {
		const lengths = ALERT_WHINE_CHIP.map(({ note }) => note.length)

		expect(lengths.at(-1)).toBeGreaterThan(Math.max(...lengths.slice(0, -1)))
	})
})
