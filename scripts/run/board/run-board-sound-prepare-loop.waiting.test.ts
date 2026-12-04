import { setImmediate as turn } from 'node:timers/promises'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_loop, type LoopPort } from './run-board-sound-prepare-loop'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wav } from './run-board-sound-wav'

// The preparer's loop takes the asks that waited while its thread loaded — a recycled thread's
// successor's among them — before its first job, so a sound an effect waits on goes before the sweep
// (joshuafolkken/kit#9399); and it tells the board of each sound it renders, so the board measures its
// silence by one render (P4).

const DIGEST = run_board_sound_wav.digest()
const OPENING = run_board_sound_prepare_ask.part_ask('rk800', ['opening', 500])
const ROW = run_board_sound_prepare_ask.sound_ask('wopr', {
	kind: 'row',
	letters: 4,
	text: 'abcd',
	key: '4',
})
const create_directory = temporary_directory()

afterEach(() => {
	vi.restoreAllMocks()
})

interface Bench {
	port: LoopPort
	sent: Array<Record<string, unknown>>
	tell: (value: unknown) => void
}

// A port with `waiting` already posted to it before the loop listens.
function bench(waiting: Array<unknown>): Bench {
	const listeners: Array<(value: unknown) => void> = []
	const sent: Array<Record<string, unknown>> = []

	return {
		sent,
		port: {
			on: (_event, listener) => {
				listeners.push(listener)
			},
			postMessage: (value) => {
				sent.push(value as Record<string, unknown>)
			},
			receive: () => {
				const message: unknown = waiting.shift()

				return message === undefined ? undefined : { message }
			},
		},
		tell: (value) => {
			for (const listener of listeners) listener(value)
		},
	}
}

async function idle(sent: ReadonlyArray<Record<string, unknown>>): Promise<void> {
	if (sent.some((message) => 'idle' in message)) return
	await turn()
	await idle(sent)
}

describe('run_board_sound_prepare_loop.run — asks waiting as it starts', () => {
	it('produces the asks that waited first, in their order, then the sweep, each once', async () => {
		const { port, sent, tell } = bench([OPENING, ROW])
		const jobs: Array<string> = []
		const running = run_board_sound_prepare_loop.run(
			port,
			{ first: ['rk800'], digest: DIGEST },
			(theme, ask): Prepared => {
				jobs.push(ask.part === undefined && ask.sound === undefined ? theme : `${theme}+`)

				return { theme, renders: 0, cpu_ms: 0, wall_ms: 0 }
			},
		)

		await idle(sent)
		tell({ close: true })
		await running

		expect(jobs.slice(0, 3)).toStrictEqual(['rk800+', 'wopr+', 'rk800'])
		expect(jobs.filter((job) => job.endsWith('+'))).toHaveLength(2)
	})
})

describe('run_board_sound_prepare_loop.run — each sound rendered', () => {
	it('tells the board of each render a job makes', async () => {
		vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-loop-'))
		const { port, sent, tell } = bench([])
		const running = run_board_sound_prepare_loop.run(
			port,
			{ first: [], digest: DIGEST },
			(theme): Prepared => {
				if (theme === 'rk800') {
					run_board_sound_wav.cached_wav(`fixture-${String(sent.length)}`, [])
				}

				return { theme, renders: 0, cpu_ms: 0, wall_ms: 0 }
			},
		)

		await idle(sent)
		tell({ close: true })
		await running

		expect(sent.filter((message) => 'rendered' in message)).toHaveLength(1)
	})
})
