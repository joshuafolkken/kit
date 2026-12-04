import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'

// A board's ports with a preparer: offered to its first showings, and the sweep started after its first
// round only while the board wants sounds — never before the round, never twice.

const { harness } = run_board_fixture
const book = run_board_sound_prepare_book

function link_spawn(): Mock<() => Link> {
	return vi.fn(() => ({ post: vi.fn(), close: vi.fn() }))
}

afterEach(() => {
	book.reset()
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
