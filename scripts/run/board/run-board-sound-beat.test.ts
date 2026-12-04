import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_beat } from './run-board-sound-beat'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'

// A long render beats at most once a beat's interval, so a preparer's silence is bounded by the beat,
// not by the render (joshuafolkken/kit#9399 Q7); a render with no listener beats nothing.

const BEAT_MS = 250
const clock = { now_ms: 0 }

afterEach(() => {
	vi.restoreAllMocks()
	run_board_sound_beat.on_beat(() => undefined, Infinity)
})

function clocked(step_ms: number): void {
	clock.now_ms = 0
	vi.spyOn(performance, 'now').mockImplementation(() => {
		clock.now_ms += step_ms

		return clock.now_ms
	})
}

describe('run_board_sound_beat.beat', () => {
	it('tells at most once a beat however often a render steps', () => {
		const told: Array<number> = []

		clocked(1)
		run_board_sound_beat.on_beat(() => {
			told.push(clock.now_ms)
		}, BEAT_MS)
		for (let step = 0; step < 1000; step += 1) run_board_sound_beat.beat()

		expect(told).toHaveLength(1000 / BEAT_MS)
		expect(told.slice(1).map((at, index) => at - (told[index] ?? 0))).toStrictEqual(
			Array.from({ length: told.length - 1 }, () => BEAT_MS),
		)
	})

	it('beats from inside a render, at each piece it lays and mixes', () => {
		const told: Array<number> = []
		const tone = { hz: 440, ms: 20, wave: 'sine' } as const
		const out = run_board_sound_shape.silence(100)

		clocked(BEAT_MS)
		run_board_sound_beat.on_beat(() => {
			told.push(clock.now_ms)
		}, BEAT_MS)
		run_board_sound_voice.add_into(out, run_board_sound_shape.tone(tone), 0)
		run_board_sound_shape.mixed(out, out, 1)

		// The tone's buffer, its adding in, the mix's buffer.
		expect(told).toHaveLength(3)
	})

	it('changes no sample a render makes', () => {
		const tone = { hz: 523, ms: 30, wave: 'square', decay_ms: 10 } as const
		const off = run_board_sound_shape.tone(tone)

		clocked(BEAT_MS)
		run_board_sound_beat.on_beat(() => undefined, BEAT_MS)

		expect(run_board_sound_shape.tone(tone)).toStrictEqual(off)
	})
})
