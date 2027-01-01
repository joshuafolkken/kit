import { setTimeout as sleep } from 'node:timers/promises'
import type { MessagePort } from 'node:worker_threads'
import { launch_timing } from '#scripts/lane/launch-timing'
import { poll } from '#scripts/lib/poll'
import { run_board_data_ports } from './run-board-data-ports'
import { run_board_gather_live } from './run-board-gather-live'
import { run_board_gather_record } from './run-board-gather-record'
import {
	run_board_gather_thread,
	type FailedPost,
	type GatherPost,
	type RoundState,
} from './run-board-gather-thread'
import { run_board_saved_state } from './run-board-saved-state'
import { run_board_spin } from './run-board-spin'
import { run_board_tick_worker, type DrawerHandle } from './tick/run-board-tick-worker'

// The live board's worker thread, once its entry (`run-board-gather-worker.ts`) has loaded it: one
// round a redraw apart of the reads off this machine, with the GitHub, roster and snapshot data stepped
// over them, each handed to the board as it lands (`run-board-gather-thread.ts`), and the frames
// `--chat` and `--once` answer from recorded after it (`run-board-gather-record.ts`), and the board's
// base drawn ahead of each second as the board asks (`run-board-tick-worker.ts`). A round that throws is
// handed over as failed, and the next round reads again; a worker started again begins from the data
// the last one handed over.

const { first_round, gather_round } = run_board_gather_thread
// When the worker posted its first round, on the board's clock (`run:board --timing`).
const FIRST_POST_PHASE = 'worker: first post at'

// A round posted to the board, the first one's time marked, with every phase the worker marked so far:
// a live round's phases were read before it is posted (`run-board-gather-thread.ts` → `end_round`), so
// they are read again after the mark, and the saved round a first start posts first
// (`run-board-saved-state.ts` → `opening`) carries them too — its own data as saved — so a board that
// leaves right after its first frame still shows the worker's start rows. A failed round carries none.
function post_round(port: MessagePort, value: GatherPost | FailedPost): void {
	launch_timing.mark_at(FIRST_POST_PHASE)
	port.postMessage('failed' in value ? value : { ...value, phases: launch_timing.phases() })
}

// Each round a recording worker hands over is saved for the next board on the run
// (`run-board-saved-state.ts`).
function saved_live(): (post: GatherPost | FailedPost) => void {
	return run_board_saved_state.saver(run_board_saved_state.file_store(), Date.now)
}

// joshuafolkken/kit#9216: the board's bases drawn here as the board asks (`run-board-tick-worker.ts`),
// over the rounds this worker posts.
function drawing(port: MessagePort, seed: unknown): DrawerHandle {
	const drawer = run_board_tick_worker.drawer_of(
		{
			post: (reply) => {
				port.postMessage(reply)
			},
			link: run_board_gather_record.link,
			now: Date.now,
			clock: performance.now.bind(performance),
		},
		seed,
	)

	port.on('message', drawer.ask)

	return drawer
}

// A first start posts the round the last board on this run saved, before its own first round, and
// starts from its data (`run-board-saved-state.ts` → `opening`); a start again is seeded by the board.
async function seed_from(seed: unknown, port: MessagePort, drawer: DrawerHandle): Promise<unknown> {
	if (seed !== undefined) return seed
	const opened = await run_board_saved_state.opening(run_board_saved_state.file_store())

	if (opened === undefined) return undefined
	post_round(port, opened.post)
	drawer.feed(opened.post)

	return opened.seed
}

async function gather_forever(port: MessagePort, given: unknown): Promise<void> {
	const ports = { ...run_board_gather_live.ports_of(true), ...run_board_data_ports.live() }
	const { seed, record } = run_board_gather_record.started_with(given)
	const save = record === undefined ? undefined : saved_live()
	const drawer = drawing(port, seed)
	let state: RoundState = first_round(await seed_from(seed, port, drawer))

	await poll.wait_for(
		async () => {
			/* oxlint-disable eslint-js/require-atomic-updates */
			// eslint-disable-next-line require-atomic-updates -- poll awaits each callback before starting the next gather
			state = await gather_round(state, ports, (value) => {
				post_round(port, value)
				drawer.feed(value)
				save?.(value)
			})
			/* oxlint-enable eslint-js/require-atomic-updates */
			record?.(state)
		},
		{ interval_ms: run_board_spin.REDRAW_MS, sleeper: sleep },
	)
}

const run_board_gather_loop = { FIRST_POST_PHASE, gather_forever }

export { run_board_gather_loop }
