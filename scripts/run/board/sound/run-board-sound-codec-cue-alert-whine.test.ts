import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_cue_alert_whine } from './run-board-sound-codec-cue-alert-whine'

// The cue's chip notes: three looped keys one after another, each gliding up to the pitch it holds, each
// over a noise floor of its own keyed with it.

const { ALERT_WHINE_CHIP } = run_board_sound_codec_cue_alert_whine
const KEYS = ALERT_WHINE_CHIP.filter(({ blocks }) => blocks > 0)
const FLOORS = ALERT_WHINE_CHIP.filter(({ blocks }) => blocks === 0)

describe('run_board_sound_codec_cue_alert_whine', () => {
	it('keys three notes one after another, each with its noise floor', () => {
		const starts = KEYS.map(({ note }) => note.at ?? 0)
		const gaps = starts.slice(1).map((start, index) => start - (starts[index] ?? 0))

		expect(starts).toHaveLength(3)
		expect(gaps.every((gap) => gap > 0)).toBe(true)
		expect(FLOORS.map(({ note }) => note.at ?? 0)).toStrictEqual(starts)
	})

	it('glides each key up to its held pitch', () => {
		const glides = KEYS.map(({ note }) => (note.speed ?? []).map(([, speed]) => speed))

		for (const speeds of glides) {
			expect(speeds[0]).toBeLessThan(speeds.at(-1) ?? 0)
			expect(speeds.at(-1)).toBeCloseTo(1, 1)
		}
	})

	it('lets the last key ring longest', () => {
		const lengths = KEYS.map(({ note }) => note.length)

		expect(lengths.at(-1)).toBeGreaterThan(Math.max(...lengths.slice(0, -1)))
	})
})
