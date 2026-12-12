import { MessageChannel } from 'node:worker_threads'
import { launch_timing } from '#scripts/lane/launch-timing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_data } from './run-board-data'
import { run_board_fixture } from './run-board-fixture'
import { run_board_gather, type GatherState } from './run-board-gather'
import { run_board_gather_listen } from './run-board-gather-listen'
import { run_board_gather_loop } from './run-board-gather-loop'
import {
	run_board_gather_thread,
	type GatherPost,
	type RoundState,
	type Seed,
} from './run-board-gather-thread'
import { run_board_saved_state } from './run-board-saved-state'
import { run_board_timing } from './run-board-timing'

// The worker's rounds as its entry runs them (`run-board-gather-worker.ts`), with no reads taken: the
// round itself, the saved state and the drawer are stood in for, and only what is posted is read.

vi.mock(import('./run-board-gather-thread'), async (original) => {
	const imported = await original()
	const thread = imported.run_board_gather_thread

	return {
		run_board_gather_thread: {
			...thread,
			first_round: vi.fn(thread.first_round),
			gather_round: vi.fn(thread.gather_round),
		},
	}
})
vi.mock(import('./run-board-saved-state'), async (original) => {
	const imported = await original()

	return {
		run_board_saved_state: {
			...imported.run_board_saved_state,
			file_store: vi.fn(),
			opening: vi.fn(),
		},
	}
})
vi.mock(import('./tick/run-board-tick-worker'), () => ({
	run_board_tick_worker: { drawer_of: () => ({ ask: vi.fn(), feed: vi.fn() }) },
}))

const { FIRST_POST_PHASE, gather_forever } = run_board_gather_loop
const { FIRST_ROUND, LOCAL, START } = run_board_fixture
const READ: GatherState = { ...run_board_gather.FRESH_GATHER, local: LOCAL, read_ms: START }
const ROUND_POST: GatherPost = run_board_gather_thread.post_of(
	FIRST_ROUND.board,
	READ,
	{ ...FIRST_ROUND.data, ...run_board_gather.read_of(READ) },
	START,
).post
const SAVED_POST: GatherPost = { read: ROUND_POST.read, data: ROUND_POST.data }
const SAVED_SEED: Seed = { data: run_board_data.posted(FIRST_ROUND.data), carried: undefined }
const channels: Array<MessageChannel> = []
// The worker entry's own start marks (`run-board-gather-worker.ts`), taken here as it takes them.
const ENTRY_ROW = 'worker: entry at'
const LOADED_ROW = 'worker: modules loaded at'

// A round that takes its phases and posts them, then waits for good: one round per case.
function one_round(): void {
	vi.mocked(run_board_gather_thread.gather_round).mockImplementation(
		async (state, _ports, post) => {
			post({ ...ROUND_POST, phases: launch_timing.phases() })

			return await new Promise<RoundState>(() => state)
		},
	)
}

// The first `count` posts the worker's rounds hand the board, over a real channel.
async function first_posts(given: unknown, count: number): Promise<Array<unknown>> {
	const channel = new MessageChannel()
	const posted: Array<unknown> = []

	channels.push(channel)
	channel.port2.on('message', (value: unknown) => {
		posted.push(value)
	})
	void gather_forever(channel.port1, given)
	await vi.waitFor(() => {
		expect(posted).toHaveLength(count)
	})

	return posted
}

// The rows of `run:board --timing` a board prints once its listener took `post` alone.
async function board_report_after(post: unknown): Promise<Array<string>> {
	const worker = { on: vi.fn(), unref: vi.fn() }
	const taken = run_board_gather_listen.listening(worker, Date.now, undefined)
	const [, on_message] = worker.on.mock.calls.find(([event]) => event === 'message') ?? []

	on_message?.(post)
	await taken()

	return run_board_timing
		.report()
		.split('\n')
		.map((line) => line.trim().split(/\s{2,}/u, 1)[0] ?? '')
}

afterEach(() => {
	for (const channel of channels.splice(0)) channel.port1.close()
	launch_timing.clear()
	vi.clearAllMocks()
})

describe('run_board_gather_loop.gather_forever', () => {
	it('marks its first post, and the first round carries that row', async () => {
		launch_timing.clear()
		one_round()
		vi.mocked(run_board_saved_state.opening).mockResolvedValue(undefined)

		const [first] = await first_posts({ seed: undefined }, 1)
		const names = launch_timing.phases().map(({ name }) => name)

		expect(names).toContain(FIRST_POST_PHASE)
		expect(first).toHaveProperty(
			'phases',
			expect.arrayContaining([expect.objectContaining({ name: FIRST_POST_PHASE })]),
		)
	})

	it('posts the round the last board saved first, and starts from its data', async () => {
		one_round()
		vi.mocked(run_board_saved_state.opening).mockResolvedValue({
			post: SAVED_POST,
			seed: SAVED_SEED,
		})

		const posted = await first_posts({ seed: undefined }, 2)

		expect(posted[0]).toStrictEqual({ ...SAVED_POST, phases: expect.any(Array) })
		expect(posted[1]).toHaveProperty('phases')
		expect(run_board_gather_thread.first_round).toHaveBeenCalledWith(SAVED_SEED)
	})

	it('starts again from the seed the board handed over, opening no saved round', async () => {
		one_round()

		await first_posts({ seed: SAVED_SEED }, 1)

		expect(run_board_saved_state.opening).not.toHaveBeenCalled()
		expect(run_board_gather_thread.first_round).toHaveBeenCalledWith(SAVED_SEED)
	})
})

describe('the worker start rows of run:board --timing', () => {
	// A board that ends right after its first frame took the saved round alone: the worker's start rows
	// reach `run:board --timing` with it, read by the board's own listener as any round's are.
	it('carries the worker’s start rows on the saved round, to a board that takes no other', async () => {
		launch_timing.clear()
		launch_timing.mark_at(ENTRY_ROW)
		launch_timing.mark_at(LOADED_ROW)
		vi.mocked(run_board_gather_thread.gather_round).mockImplementation(
			async (state) => await new Promise<RoundState>(() => state),
		)
		vi.mocked(run_board_saved_state.opening).mockResolvedValue({
			post: SAVED_POST,
			seed: SAVED_SEED,
		})

		const [saved] = await first_posts({ seed: undefined }, 1)

		launch_timing.clear()
		expect(await board_report_after(saved)).toStrictEqual(
			expect.arrayContaining([ENTRY_ROW, LOADED_ROW, FIRST_POST_PHASE]),
		)
	})
})
