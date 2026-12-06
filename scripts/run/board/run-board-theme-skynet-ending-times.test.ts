import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_ending_times } from './run-board-theme-skynet-ending-times'

// The shutdown's film time table (cmmbBo8RYoE, ms from the red shot's first frame at 29.97 fps).

const { COLLAPSE, DOT_FADE, FRAME_MS, LINE_ENDS, SHOT, SOUND_AT, frame_start } =
	run_board_theme_skynet_ending_times

describe('run_board_theme_skynet_ending_times', () => {
	it('collapses at 1.801 s, draws the line, the dot, black at 3.94 s and holds it a second', () => {
		expect(SHOT).toStrictEqual({ collapse: 1801, line: 2035, dot: 2840, black: 3940, end: 4940 })
	})

	it('steps a film frame at 29.97 fps', () => {
		expect(FRAME_MS).toBeCloseTo(33.3667)
		expect(frame_start(34)).toBeCloseTo(FRAME_MS)
		expect(frame_start(33)).toBe(0)
	})

	it('squeezes the band top first, the bottom following', () => {
		const [first, second, third] = COLLAPSE

		expect(first).toStrictEqual(second)
		expect(third?.top).toBeGreaterThan(first?.top ?? 1)
		expect(COLLAPSE.at(-1)).toStrictEqual({ top: 0.505, bottom: 0.611 })
	})

	it('draws the line’s ends in from frame 78, both sides at once', () => {
		expect(LINE_ENDS[0]).toStrictEqual({ frame: 0, left: 0, right: 1 })
		expect(LINE_ENDS[1]).toStrictEqual({ frame: 78, left: 0.046, right: 0.941 })
		expect(LINE_ENDS.at(-1)?.frame).toBe(84)
	})

	it('fades the dot over eight frames', () => {
		expect(DOT_FADE.map(({ level }) => level)).toStrictEqual([
			1, 1, 0.85, 0.79, 0.72, 0.62, 0.61, 0.31,
		])
	})

	it('names the sound’s instants on the same clock', () => {
		expect(SOUND_AT).toStrictEqual({ bursts: [180, 405, 1125, 1405], lambda: 1745, click: 2665 })
	})
})
