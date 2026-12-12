import { afterEach, describe, expect, it } from 'vitest'
import { run_board_sound_probe } from './run-board-sound-probe'

// Whether the sound cache renders now: a probe noting what it would render, a `held` call, and a thread
// that holds its renders back.

const { held, is_holding, is_probing, note_absent, note_missing, withhold, would_render } =
	run_board_sound_probe

function never(): boolean {
	return false
}

function always(): boolean {
	return true
}

afterEach(() => {
	withhold(never)
})

describe('run_board_sound_probe.would_render', () => {
	it('says a probe met a sound still to render, holding renders back while it runs', () => {
		const seen: Array<boolean> = []

		expect(
			would_render(() => {
				seen.push(is_probing(), is_holding())
				note_absent()
			}),
		).toBe(true)
		expect(seen).toStrictEqual([true, true])
		expect([is_probing(), is_holding()]).toStrictEqual([false, false])
	})

	it('says a probe that met nothing to render would render nothing', () => {
		expect(would_render(never)).toBe(false)
	})

	it('notes nothing absent outside a probe', () => {
		note_absent()

		expect(would_render(never)).toBe(false)
	})
})

describe('run_board_sound_probe.held', () => {
	it('gives the value and whether a sound was held back, holding renders back only within', () => {
		const result = held(() => {
			note_missing()

			return is_holding()
		})

		expect(result).toStrictEqual({ value: true, is_missing: true })
		expect(is_holding()).toBe(false)
	})

	it('says nothing was held back where no sound was missing', () => {
		expect(held(() => 1)).toStrictEqual({ value: 1, is_missing: false })
	})
})

describe('run_board_sound_probe.withhold', () => {
	it('holds renders back while the thread says so', () => {
		withhold(always)

		expect(is_holding()).toBe(true)
	})
})
