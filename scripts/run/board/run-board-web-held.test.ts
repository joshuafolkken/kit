import { describe, expect, it } from 'vitest'
import { run_board_web_held } from './run-board-web-held'

// The page's keys and buttons while its board is not started yet.

const { held_of, hold, release, work } = run_board_web_held

describe('run_board_web_held', () => {
	it('works an action at once while nothing is held', () => {
		const worked: Array<string> = []

		work(held_of(), () => {
			worked.push('a')
		})

		expect(worked).toStrictEqual(['a'])
	})

	it('holds actions and works each once, in order, as it is released', () => {
		const held = held_of()
		const worked: Array<string> = []

		hold(held)

		for (const key of ['a', 'b']) {
			work(held, () => {
				worked.push(key)
			})
		}

		expect(worked).toStrictEqual([])
		release(held)
		release(held)

		expect(worked).toStrictEqual(['a', 'b'])
	})
})
