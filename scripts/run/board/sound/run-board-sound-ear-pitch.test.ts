import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import { run_board_sound_ear_pitch } from './run-board-sound-ear-pitch'

// `josh board:ear pitch`: the fundamental per frame by the YIN estimator, 0 where a frame is silent.

const { SAMPLE_RATE, sine, swept } = run_board_sound_ear_fixture
const { pitch } = run_board_sound_ear_pitch
const EVERY_MS = 100
const HALF_SECOND = SAMPLE_RATE / 2
const INNER = [1, 2, 3]
const HARMONICS = [1, 2, 3, 4, 5]

describe('run_board_sound_ear_pitch.pitch', () => {
	it('reads a frame every `every` ms through the samples', () => {
		const points = pitch(sine(220, HALF_SECOND), EVERY_MS)

		expect(points.map(({ at_ms }) => at_ms)).toStrictEqual([0, 100, 200, 300, 400])
	})

	it('reads a held tone’s Hz, clear, on the frames inside it', () => {
		const points = pitch(sine(220, HALF_SECOND), EVERY_MS)

		for (const index of INNER) {
			expect(points[index]?.hz).toBeCloseTo(220, 0)
			expect(points[index]?.clarity).toBeGreaterThan(0.9)
		}
	})

	it('reads a harmonic-rich tone at its fundamental, not a harmonic', () => {
		const partials = HARMONICS.map((harmonic) => sine(200 * harmonic, HALF_SECOND, 0.05))
		const rich = new Float64Array(HALF_SECOND).map((_, index) =>
			partials.reduce((sum, partial) => sum + (partial[index] ?? 0), 0),
		)

		expect(pitch(rich, EVERY_MS)[2]?.hz).toBeCloseTo(200, 0)
	})

	it('follows a rising tone', () => {
		const rising = swept((seconds) => 200 + 400 * seconds, HALF_SECOND)
		const hz = INNER.map((index) => pitch(rising, EVERY_MS)[index]?.hz ?? 0)

		expect(hz[0]).toBeLessThan(hz[1] ?? 0)
		expect(hz[1]).toBeLessThan(hz[2] ?? 0)
	})

	it('reads silence as silent', () => {
		const points = pitch(new Float64Array(HALF_SECOND), EVERY_MS)

		expect(points.every(({ hz, clarity }) => hz === 0 && clarity === 0)).toBe(true)
	})
})
