import { describe, expect, it, vi } from 'vitest'
import { run_board_cli } from './run-board-cli'
import type { GatherWorker } from './run-board-gather-listen'
import { run_board_gather_thread } from './run-board-gather-thread'

// joshuafolkken/kit#9216: a live terminal board starts its gather worker before it takes its screen —
// the same start the first redraw's gather would make, made once and early — so the worker's start
// overlaps the board's own. A board that gathers where it draws starts none, and a worker that fails
// before the first gather leads to the same failed round and fresh start as one that fails later.

const { worker_gatherer } = run_board_gather_thread
const FAILED_MS = 5

const worker_spawn = vi.hoisted(() => vi.fn())

vi.mock('node:worker_threads', () => ({ Worker: worker_spawn }))

interface Fake extends GatherWorker {
	emit: (event: string, value?: unknown) => void
}

function fake_worker(): Fake {
	const listeners = new Map<string, (value: unknown) => void>()

	return {
		on: (event, listener) => listeners.set(event, listener),
		unref: vi.fn(),
		postMessage: vi.fn(),
		emit: (event, value) => listeners.get(event)?.(value),
	}
}

// A spawn of fake workers, each handed back in `spawned`.
function spawning(): { spawn: () => Fake; spawned: Array<Fake> } {
	const spawned: Array<Fake> = []

	return {
		spawn: () => {
			const worker = fake_worker()

			spawned.push(worker)

			return worker
		},
		spawned,
	}
}

describe('run_board_gather_thread.worker_gatherer, eager', () => {
	it('starts its worker at once, and the first gather starts none again', () => {
		const { spawn, spawned } = spawning()
		const gather = worker_gatherer(spawn, () => 0, undefined, true)

		expect(spawned).toHaveLength(1)
		void gather('background')

		expect(spawned).toHaveLength(1)
	})

	it('starts none before the first gather where it is not eager', () => {
		const { spawn, spawned } = spawning()

		worker_gatherer(spawn)

		expect(spawned).toHaveLength(0)
	})

	it('says a worker that failed before the first gather failed, and starts another', async () => {
		const { spawn, spawned } = spawning()
		const gather = worker_gatherer(spawn, () => FAILED_MS, undefined, true)

		spawned[0]?.emit('exit', 1)
		const round = await gather('background')

		expect(round).toMatchObject({ read_failed_ms: FAILED_MS, read_error: 'exit 1' })
		expect(spawned).toHaveLength(2)
	})
})

describe('run_board_cli.live_ports', () => {
	it('starts the worker for a live board, once, and none for one that gathers where it draws', () => {
		worker_spawn.mockImplementation(fake_worker)

		run_board_cli.live_ports(false)
		expect(worker_spawn).not.toHaveBeenCalled()

		run_board_cli.live_ports(true)
		expect(worker_spawn).toHaveBeenCalledOnce()
	})
})
