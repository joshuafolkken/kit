import { setImmediate as turn } from 'node:timers/promises'
import { MessageChannel, receiveMessageOnPort, type MessagePort } from 'node:worker_threads'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_cue_file } from './run-board-sound-cue-file'
import type { Prepared } from './run-board-sound-prepare'
import { run_board_sound_prepare_ask } from './run-board-sound-prepare-ask'
import { run_board_sound_prepare_host } from './run-board-sound-prepare-host'
import { run_board_sound_prepare_loop, type LoopPort } from './run-board-sound-prepare-loop'
import { run_board_sound_store } from './run-board-sound-store'
import { run_board_sound_wav } from './run-board-sound-wav'

// The preparer's loop takes the asks that waited while its thread loaded — a recycled thread's
// successor's among them — before its first job, in their order (joshuafolkken/kit#9399); and it tells the board of each sound it renders, so the board measures its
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
	it('produces the asks that waited, in their order, each once, and nothing else', async () => {
		const { port, sent, tell } = bench([OPENING, ROW, { id: 'magi', theme: 'magi' }])
		const jobs: Array<string> = []
		const running = run_board_sound_prepare_loop.run(
			port,
			{ digest: DIGEST },
			run_board_sound_prepare_host.node_host,
			(theme, ask): Prepared => {
				jobs.push(ask.part === undefined && ask.sound === undefined ? theme : `${theme}+`)

				return { theme, renders: 0, cpu_ms: 0, wall_ms: 0 }
			},
		)

		await idle(sent)
		tell({ close: true })
		await running

		expect(jobs).toStrictEqual(['rk800+', 'wopr+', 'magi'])
	})
})

// Each move the loop told through `port`, as `<id>:<event>` or `idle`, up to its first idle.
async function told_until_idle(
	port: MessagePort,
	told: Array<string> = [],
): Promise<Array<string>> {
	const waiting = receiveMessageOnPort(port)

	if (waiting === undefined) {
		await turn()

		return await told_until_idle(port, told)
	}

	const message = waiting.message as Record<string, unknown>

	if ('idle' in message) return [...told, 'idle']
	if (!('event' in message)) return await told_until_idle(port, told)

	return await told_until_idle(port, [
		...told,
		`${String(message['id'])}:${String(message['event'])}`,
	])
}

// The loop on the thread's end of a real channel, as the worker wires it.
function wired(port: MessagePort): LoopPort {
	return {
		on: (event, listener) => port.on(event, listener),
		postMessage: (value) => {
			port.postMessage(value)
		},
		receive: () => receiveMessageOnPort(port),
	}
}

describe('run_board_sound_prepare_loop.run — asks waiting on a real MessagePort', () => {
	it('works the asks posted before it listened before it first idles, in their order', async () => {
		const { port1, port2 } = new MessageChannel()

		for (const theme of ['magi', 'wopr']) port2.postMessage({ id: theme, theme })
		const running = run_board_sound_prepare_loop.run(
			wired(port1),
			{ digest: DIGEST },
			run_board_sound_prepare_host.node_host,
			(theme): Prepared => ({ theme, renders: 0, cpu_ms: 0, wall_ms: 0 }),
		)
		const told = await told_until_idle(port2)

		port2.postMessage({ close: true })
		await running
		port1.close()

		// The theme asked last goes first among the themes (`run-board-sound-prepare-queue.ts`).
		expect(told).toStrictEqual(['wopr:start', 'wopr:done', 'magi:start', 'magi:done', 'idle'])
	})
})

describe('run_board_sound_prepare_loop.run — each sound rendered', () => {
	it('tells the board of each render a job makes', async () => {
		vi.spyOn(run_board_sound_store, 'scope').mockReturnValue(create_directory('josh-loop-'))
		vi.spyOn(run_board_sound_cue_file, 'made').mockReturnValue()
		const { port, sent, tell } = bench([{ id: 'rk800', theme: 'rk800' }])
		const running = run_board_sound_prepare_loop.run(
			port,
			{ digest: DIGEST },
			run_board_sound_prepare_host.node_host,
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
