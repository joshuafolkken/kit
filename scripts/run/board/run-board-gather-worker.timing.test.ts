import { Worker } from 'node:worker_threads'
import { launch_timing } from '#scripts/lane/launch-timing'
import { poll } from '#scripts/lib/poll'
import { afterEach, describe, expect, it } from 'vitest'
import { run_board_gather_loop } from './run-board-gather-loop'
import { run_board_gather_thread } from './run-board-gather-thread'
import { run_board_timing } from './run-board-timing'
import { run_board_worker_entry } from './run-board-worker-entry'

// Every stage of a live board's worker start has its row in `run:board --timing` (`prompts/performance.md`,
// its section on measuring): the worker's entry, its module load, its first round and first post, and
// the board receiving it. The table prints whatever was marked, so the rows are held here by a real
// worker's start: a mark dropped from a stage drops its row, and this fails. The board's own rows (code
// load, screen enter, first read, first frame) are `run-board-timing.test.ts`'s, and the spawn's
// `run-board-gather-thread.test.ts`'s.

const { worker_gatherer, worker_options } = run_board_gather_thread
// The worker starts tsx and takes real reads before its first round; its first post can come a round
// later.
const START_MS = 90_000
const POLL_MS = 500
// Rounds after the first, a redraw apart, before the start rows are taken as missing.
const POLL_ATTEMPTS = 20
const ENTRY_ROW = 'worker: entry at'
const LOADED_ROW = 'worker: modules loaded at'
const RECEIVED_ROW = 'worker post received at'
const WORKER_START_ROWS: ReadonlyArray<string> = [
	ENTRY_ROW,
	LOADED_ROW,
	'worker: first round at',
	run_board_gather_loop.FIRST_POST_PHASE,
	RECEIVED_ROW,
	'worker: first answer',
]
// The marks taken on the process clock, in the order a worker start passes them. The round's end is
// not among them: an early post of the run's read can come before it.
const CLOCK_ORDER: ReadonlyArray<string> = [
	ENTRY_ROW,
	LOADED_ROW,
	run_board_gather_loop.FIRST_POST_PHASE,
	RECEIVED_ROW,
]
const workers: Array<Worker> = []

// The source worker, started the way a source-run board starts it, with no record setup.
function spawn(): Worker {
	const launch = run_board_worker_entry.launch_of(false, [])
	const worker = new Worker(launch.url, worker_options(launch))

	workers.push(worker)

	return worker
}

function missing_rows(): Array<string> {
	const recorded = new Set(launch_timing.phases().map(({ name }) => name))

	return WORKER_START_ROWS.filter((row) => !recorded.has(row))
}

// The rounds a board takes from a real worker until every start row is marked, or the attempts run out.
async function started(): Promise<void> {
	const gather = worker_gatherer(spawn)

	await poll.poll_until(
		async () => {
			await gather('background')

			return missing_rows().length === 0
		},
		{ attempts: POLL_ATTEMPTS, interval_ms: POLL_MS },
	)
}

afterEach(async () => {
	await Promise.all(workers.splice(0).map(async (worker) => await worker.terminate()))
	launch_timing.clear()
})

describe('run:board --timing on a real worker start', () => {
	it(
		'records and prints a row for every stage of the worker start',
		async () => {
			launch_timing.clear()
			await started()
			const report = run_board_timing.report()

			expect(
				WORKER_START_ROWS.filter((row) => !report.includes(row)),
				'A stage of the worker start has no row in `run:board --timing`: mark it with ' +
					'`launch_timing.mark_at` where it happens, and list it here.',
			).toStrictEqual([])
		},
		START_MS,
	)

	// The worker's marks are taken on its own thread, yet read on the board's clock
	// (`launch_timing.mark_at`): both share the process's time origin, so they fall in the order they
	// happened, the board's receipt after the worker's post.
	it(
		'reads the worker’s marks on the board’s clock, in the order they happened',
		async () => {
			launch_timing.clear()
			const spawned_at = performance.now()

			await started()
			const marked = new Map(launch_timing.phases().map(({ name, ms }) => [name, ms]))
			const times = [spawned_at, ...CLOCK_ORDER.map((name) => marked.get(name))]

			expect(times.every((ms) => ms !== undefined)).toBe(true)
			expect(times, CLOCK_ORDER.join(' ≤ ')).toStrictEqual(
				times.toSorted((left = 0, right = 0) => left - right),
			)
		},
		START_MS,
	)
})
