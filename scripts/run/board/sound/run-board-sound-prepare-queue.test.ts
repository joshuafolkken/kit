import { describe, expect, it } from 'vitest'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_queue } from './run-board-sound-prepare-queue'

// The preparer's queue: each ask waits at most once by its id, a single sound an effect waits on goes
// before every theme in the order asked, the theme asked last goes first of the themes, and one in
// flight is never queued again.

const { is_idle, queue_of, request, settle, take } = run_board_sound_prepare_queue
const { part_ask, sound_ask, theme_ask } = run_board_sound_prepare_ask

function order(queue: ReturnType<typeof queue_of>): Array<string> {
	return queue.waiting.map((job) => job.id)
}

function row(letters: number): ReturnType<typeof sound_ask> {
	return sound_ask('rk800', {
		kind: 'row',
		letters,
		text: 'x'.repeat(letters),
		key: String(letters),
	})
}

describe('run_board_sound_prepare_queue — themes', () => {
	it('puts the theme asked last at the front, each theme once (A → B → C → A)', () => {
		const queue = queue_of(['trace', 'flux', 'codec', 'skynet'])

		for (const theme of ['codec', 'skynet', 'flux', 'codec']) request(queue, theme_ask(theme))

		expect(order(queue)).toStrictEqual(['codec', 'flux', 'skynet', 'trace'])
	})

	it('queues nothing for an ask in flight asked again', () => {
		const queue = queue_of(['rk800', 'wopr'])

		take(queue)
		request(queue, theme_ask('rk800'))
		request(queue, theme_ask('rk800'))

		expect(order(queue)).toStrictEqual(['wopr'])
	})
})

describe('run_board_sound_prepare_queue — single sounds an effect waits on', () => {
	it('puts each before every theme, in the order asked, each once', () => {
		const queue = queue_of(['rk800', 'wopr'])

		request(queue, row(7))
		request(queue, part_ask('rk800', ['ending', 2000]))
		request(queue, row(7))
		request(queue, theme_ask('skynet'))

		expect(order(queue)).toStrictEqual([
			'rk800:ending:2000',
			'rk800:row:7',
			'skynet',
			'rk800',
			'wopr',
		])
	})

	it('waits behind the job in flight, never cutting it', () => {
		const queue = queue_of(['rk800', 'wopr'])

		take(queue)
		request(queue, row(9))

		expect(queue.in_flight?.id).toBe('rk800')
		expect(order(queue)).toStrictEqual(['rk800:row:9', 'wopr'])
	})

	it('is idle once every job is taken and settled', () => {
		const queue = queue_of(['skynet'])

		expect(is_idle(queue)).toBe(false)
		take(queue)
		expect(is_idle(queue)).toBe(false)
		settle(queue)
		expect(is_idle(queue)).toBe(true)
		expect(take(queue)).toBeUndefined()
	})
})
