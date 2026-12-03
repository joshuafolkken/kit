import { launch_timing } from '#scripts/lane/launch-timing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_gather_record } from './run-board-gather-record'
import { run_board_gather_thread } from './run-board-gather-thread'

// `run:board --timing`'s row for when the board spawned its worker; the worker's own start rows are
// `run-board-gather-worker.timing.test.ts`'s. No thread starts: the Worker constructor is stubbed.

const worker_spawn = vi.hoisted(() => vi.fn())

vi.mock('node:worker_threads', () => ({ Worker: worker_spawn }))

afterEach(() => {
	launch_timing.clear()
})

describe('run_board_gather_thread.spawner under --timing', () => {
	it('marks when the board spawned the worker', () => {
		launch_timing.clear()
		worker_spawn.mockImplementationOnce(function create_worker() {
			return {}
		})

		run_board_gather_thread.spawner(run_board_gather_record.setup_of('wopr', 'shapes'))(undefined)

		expect(
			launch_timing.phases().map(({ name }) => name),
			'The worker spawn has no row in `run:board --timing`: mark it where the board spawns it.',
		).toStrictEqual(['worker spawn at'])
	})
})
