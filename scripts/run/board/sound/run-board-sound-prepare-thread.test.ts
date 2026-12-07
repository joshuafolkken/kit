import { launch_timing } from '#scripts/lane/launch-timing'
import { unref_timer } from '#scripts/lib/unref-timer'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'

// A board's ports with a preparer: offered to its showings, its thread started by the first ask and no
// sweep started by its rounds; and the timer its silence deadline runs on.

const { harness } = run_board_fixture
const book = run_board_sound_prepare_book
const { SILENCE_MS } = book

function link_spawn(): Mock<() => Link> {
	return vi.fn(() => ({ post: vi.fn(), close: vi.fn() }))
}

afterEach(() => {
	book.reset()
})

// The silence deadline's timer: it holds no process open, fires once its time is up, and its cancel
// stops it. Fake timers: no time passes for real.
describe('run_board_sound_prepare_thread.let_go_timer', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
	})

	it('is unref’d, fires once its time is up, and fires nothing once cancelled', () => {
		vi.useFakeTimers()
		const detached = vi.spyOn(unref_timer, 'detached')
		const fired = { kept: vi.fn(), cancelled: vi.fn() }

		run_board_sound_prepare_thread.let_go_timer(fired.kept, SILENCE_MS)
		const cancel = run_board_sound_prepare_thread.let_go_timer(fired.cancelled, SILENCE_MS)
		const timers = detached.mock.results.map(({ value }) => value as ReturnType<typeof setTimeout>)

		cancel()
		vi.advanceTimersByTime(SILENCE_MS)

		expect(timers.map((timer) => timer.hasRef())).toStrictEqual([false, false])
		expect([fired.kept.mock.calls.length, fired.cancelled.mock.calls.length]).toStrictEqual([1, 0])
	})
})

describe('run_board_sound_prepare_thread.prepared_ports', () => {
	it('starts no thread as rounds come in — no sweep — and one at the first ask', async () => {
		const spawn = link_spawn()
		const { ports } = harness(undefined, [])
		const prepared = run_board_sound_prepare_thread.prepared_ports(ports, spawn)

		book.want(() => true)
		await prepared.gather('background')
		await prepared.gather('background')
		expect(spawn).not.toHaveBeenCalled()
		void book.ask('rk800')

		expect([spawn.mock.calls.length, book.can_prepare()]).toStrictEqual([1, true])
	})
})

// The board's thread renders no sound, so a thread's close row tells of no renders of the board's.
describe('run_board_sound_prepare_thread.link_of', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('closes the thread and marks its close as the row `sound preparer <k> closed`', () => {
		const mark = vi.spyOn(launch_timing, 'mark').mockReturnValue(undefined)
		const worker = { postMessage: vi.fn() }

		run_board_sound_prepare_thread.link_of(worker).close()

		expect(worker.postMessage).toHaveBeenCalledWith({ close: true })
		expect(mark.mock.calls[0]?.[0]).toMatch(/^sound preparer \d+ closed$/u)
	})
})
