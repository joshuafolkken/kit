import { describe, expect, it } from 'vitest'
import { board_smooth_replay } from './board-smooth-replay'

// `josh board:smooth-check`'s replay: the live stress board through the real frame loop on a virtual
// clock, its writes timed from the scene's start; smoothness off draws only on tick boundaries.

const { SCENES, picked, replay } = board_smooth_replay
const TICK_MS = 50

describe('board_smooth_replay.picked', () => {
	it('picks the names given, in their order; all where none is given', () => {
		expect(picked('r,n', SCENES, String)).toStrictEqual(['r', 'n'])
		expect(picked(undefined, SCENES, String)).toStrictEqual([...SCENES])
	})

	it('picks none where one name is unknown', () => {
		expect(picked('n,x', SCENES, String)).toBeUndefined()
	})
})
const MS_PER_SECOND = 1000
const LIVE = { rows: 50, columns: 200 }
const TIMEOUT_MS = 60_000

describe('board_smooth_replay.replay', () => {
	it(
		'replays a second of the live board, every write timed inside it',
		async () => {
			const replayed = await replay({ value: 'wopr', scene: 'idle', seconds: 1, is_smooth: true })
			const times = replayed.writes.map(({ at_ms }) => at_ms)

			expect(replayed.base).toMatchObject(LIVE)
			expect(times.length).toBeGreaterThan(1)
			expect(times.every((at_ms) => at_ms >= 0 && at_ms < MS_PER_SECOND)).toBe(true)
		},
		TIMEOUT_MS,
	)

	it(
		'with smoothness off, writes the theme only on tick boundaries',
		async () => {
			const replayed = await replay({
				value: 'wopr',
				scene: 'opening',
				seconds: 1,
				is_smooth: false,
			})

			expect(replayed.writes.every(({ at_ms }) => at_ms % TICK_MS === 0)).toBe(true)
		},
		TIMEOUT_MS,
	)
})
