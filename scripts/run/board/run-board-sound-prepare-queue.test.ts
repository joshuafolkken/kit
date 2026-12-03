import { describe, expect, it } from 'vitest'
import { run_board_sound_prepare_queue } from './run-board-sound-prepare-queue'

// The preparer's queue: the theme asked last goes next, a theme waits at most once, one in flight is
// never queued again for nothing, and parts asked of it wait behind it.

const { is_idle, queue_of, request, settle, take } = run_board_sound_prepare_queue

function order(queue: ReturnType<typeof queue_of>): Array<string> {
	return queue.waiting.map((job) => job.theme)
}

describe('run_board_sound_prepare_queue', () => {
	it('puts the theme asked last at the front, each theme once (A → B → C → A)', () => {
		const queue = queue_of(['trace', 'flux', 'codec', 'nixie'])

		for (const theme of ['codec', 'nixie', 'flux', 'codec']) request(queue, theme)

		expect(order(queue)).toStrictEqual(['codec', 'flux', 'nixie', 'trace'])
	})

	it('queues nothing for a theme in flight asked again without new parts', () => {
		const queue = queue_of(['rk800', 'wopr'])

		take(queue)
		request(queue, 'rk800')
		request(queue, 'rk800')

		expect(order(queue)).toStrictEqual(['wopr'])
	})
})

describe('run_board_sound_prepare_queue — parts and idling', () => {
	it('queues the new parts of a theme in flight behind it as a job of their own', () => {
		const queue = queue_of(['rk800', 'wopr'])

		take(queue)
		request(queue, 'rk800', [['opening', 3000]])
		request(queue, 'rk800', [
			['opening', 3000],
			['ending', 2000],
		])

		expect(queue.waiting[0]).toStrictEqual({
			theme: 'rk800',
			parts: [
				['opening', 3000],
				['ending', 2000],
			],
		})
		expect(order(queue)).toStrictEqual(['rk800', 'wopr'])
	})

	it('is idle once every job is taken and settled', () => {
		const queue = queue_of(['magi'])

		expect(is_idle(queue)).toBe(false)
		take(queue)
		expect(is_idle(queue)).toBe(false)
		settle(queue)
		expect(is_idle(queue)).toBe(true)
		expect(take(queue)).toBeUndefined()
	})
})
