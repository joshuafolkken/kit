import { getCompileCacheDir } from 'node:module'
import { launch_timing } from '#scripts/lane/launch-timing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_gather_record, type RecordSetup } from './run-board-gather-record'
import { run_board_gather_thread, type WorkerSeed } from './run-board-gather-thread'
import { run_board_worker_entry } from './run-board-worker-entry'

// How the board spawns its worker: with what it records its frames with and the board's compile cache,
// and — for `run:board --timing` — a row for when it spawned it; the worker's own start rows are
// `run-board-gather-worker.timing.test.ts`'s. No thread starts: the Worker constructor is stubbed, and
// the board's compile cache directory is read from a stand-in.

const worker_spawn = vi.hoisted(() => vi.fn())
const COMPILE_CACHE = '/project/node_modules/.cache/kit-josh-compile/0123456789abcdef'

vi.mock('node:worker_threads', () => ({ Worker: worker_spawn }))
vi.mock(import('node:module'), async (original) => ({
	...(await original()),
	getCompileCacheDir: vi.fn<() => string | undefined>(),
}))

const SETUP: RecordSetup = run_board_gather_record.setup_of('wopr', 'shapes')

function spawned_with(): unknown {
	worker_spawn.mockImplementationOnce(function create_worker() {
		return {}
	})
	run_board_gather_thread.spawner(SETUP)(undefined)

	return worker_spawn.mock.calls.at(-1)
}

afterEach(() => {
	launch_timing.clear()
	vi.clearAllMocks()
})

// joshuafolkken/kit#8161: the worker is started with what it records its frames with.
describe('run_board_gather_thread.spawner', () => {
	it('passes the loader options, the record setup, the compile cache and the link environment to the Worker', () => {
		vi.mocked(getCompileCacheDir).mockReturnValueOnce(COMPILE_CACHE)
		const launch = run_board_worker_entry.launch_of(false, process.execArgv)
		const worker_data: WorkerSeed = { seed: undefined, setup: SETUP, compile_cache: COMPILE_CACHE }

		expect(spawned_with()).toStrictEqual([
			launch.url,
			{
				...run_board_gather_thread.worker_options(launch),
				env: run_board_gather_record.worker_environment(SETUP),
				workerData: worker_data,
			},
		])
	})

	it('hands the worker no compile cache where the board has none', () => {
		vi.mocked(getCompileCacheDir).mockReturnValueOnce(undefined)

		expect(spawned_with()).toHaveProperty([1, 'workerData', 'compile_cache'], undefined)
	})
})

describe('run_board_gather_thread.spawner under --timing', () => {
	it('marks when the board spawned the worker', () => {
		launch_timing.clear()
		spawned_with()

		expect(
			launch_timing.phases().map(({ name }) => name),
			'The worker spawn has no row in `run:board --timing`: mark it where the board spawns it.',
		).toStrictEqual(['worker spawn at'])
	})
})
