import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { run_board_fixture } from './run-board-fixture'
import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'
import { run_board_sound_prepare_thread } from './run-board-sound-prepare-thread'

// A board's ports with a preparer: offered to its first showings, and the sweep started after its first
// round only while the board wants sounds — never before the round, never twice.

const { harness } = run_board_fixture
const book = run_board_sound_prepare_book

function link_spawn(): Mock<(start: { first: ReadonlyArray<string | undefined> }) => Link> {
	return vi.fn(() => ({ post: vi.fn(), close: vi.fn() }))
}

afterEach(() => {
	book.reset()
})

describe('run_board_sound_prepare_thread.prepared_ports', () => {
	it('sweeps once the first round is in, once, where the sound switch is on', async () => {
		const spawn = link_spawn()
		const { ports } = harness(undefined, [])
		const prepared = run_board_sound_prepare_thread.prepared_ports(
			ports,
			{ first: ['rk800'] },
			spawn,
		)

		book.want(() => true)
		expect(spawn).not.toHaveBeenCalled()
		await prepared.gather('background')
		await prepared.gather('background')

		expect(spawn).toHaveBeenCalledTimes(1)
		expect(spawn).toHaveBeenCalledWith({ first: ['rk800'] })
	})

	it('starts nothing while the sound switch is off', async () => {
		const spawn = link_spawn()
		const { ports } = harness(undefined, [])
		const prepared = run_board_sound_prepare_thread.prepared_ports(ports, { first: [] }, spawn)

		book.want(() => false)
		await prepared.gather('background')

		expect(spawn).not.toHaveBeenCalled()
		expect(book.can_prepare()).toBe(true)
	})
})
