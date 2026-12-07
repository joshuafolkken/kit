import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_cli } from './run-board-cli'
import { run_board_exit_record, type ExitGuard } from './run-board-exit-record'
import { run_board_fixture } from './run-board-fixture'
import { run_board_live } from './run-board-live'
import { run_board_output_hold } from './run-board-output-hold'
import type { BoardPorts } from './run-board-state'
import { run_board_write_port } from './run-board-write-port'
import { run_board_sound_player } from './sound/run-board-sound-player'
import { run_board_sound_prune } from './sound/run-board-sound-prune'

// joshuafolkken/kit#9008: the screen's leave says what was held meanwhile, and the board's own writes
// (its frames and its bell) still reach the terminal while the rest is held.

afterEach(() => {
	vi.restoreAllMocks()
})

// A live board on the process's own ports, its guard, prune and watch faked; the board it watched.
async function process_watched(): Promise<{ guard: ExitGuard; board: BoardPorts | undefined }> {
	const guard = {
		on_exit: vi.fn(),
		on_stop: vi.fn(),
		record: vi.fn(),
		failed: vi.fn(),
		release: vi.fn(),
	}

	vi.spyOn(run_board_exit_record, 'start').mockReturnValue(guard)
	vi.spyOn(run_board_write_port, 'unblock').mockReturnValue()
	const watch = vi.spyOn(run_board_live, 'watch').mockRejectedValue(run_board_fixture.STOPPED)

	vi.spyOn(run_board_cli.LIVE_PORTS, 'is_tty', 'get').mockReturnValue(true)
	await expect(run_board_cli.run([])).rejects.toBe(run_board_fixture.STOPPED)

	return { guard, board: watch.mock.calls[0]?.[0] }
}

// The sound cache's prune runs on the process's own board alone, never on a test's ports.
describe('run_board_cli.run sound cache prune', () => {
	it('starts no prune for a live board on a test’s ports', async () => {
		const start = vi.spyOn(run_board_sound_prune, 'start')
		const { ports } = run_board_fixture.harness(undefined, [])

		await expect(run_board_cli.run([], ports)).rejects.toBe(run_board_fixture.STOPPED)
		expect(start).not.toHaveBeenCalled()
	})

	it('starts one prune for a live board on the process’s own ports', async () => {
		const start = vi.spyOn(run_board_sound_prune, 'start').mockReturnValue()

		await process_watched()
		expect(start).toHaveBeenCalledOnce()
	})
})

// joshuafolkken/kit#9341: a clean signal's stops reach the guard the live board holds the process with.
describe('run_board_cli.run on_stop', () => {
	it('hands the live board the guard’s stop registration', async () => {
		vi.spyOn(run_board_sound_prune, 'start').mockReturnValue()
		const { guard, board } = await process_watched()

		expect(board?.on_stop).toBe(guard.on_stop)
	})

	it('hands a board on a test’s ports no stop registration', async () => {
		const watch = vi.spyOn(run_board_live, 'watch').mockRejectedValue(run_board_fixture.STOPPED)
		const { ports } = run_board_fixture.harness(undefined, [])

		await expect(run_board_cli.run([], ports)).rejects.toBe(run_board_fixture.STOPPED)
		expect(watch.mock.calls[0]?.[0].on_stop).toBeUndefined()
	})
})

type Leaving = Parameters<typeof run_board_cli.leaving>

// The exit guard registers the leave; the test runs it as the process would on its way out.
function registered_leave(leave: () => void, release: () => void): () => void {
	const registered: Array<() => void> = []
	const exits = {
		on_exit: (listener: () => void) => {
			registered.push(listener)
		},
	} as unknown as NonNullable<Leaving[0]>
	const live = { on_exit: vi.fn() } as unknown as Leaving[1]

	run_board_cli.leaving(exits, live, release)(leave)

	return () => {
		for (const listener of registered) listener()
	}
}

describe('run_board_cli.leaving', () => {
	it('releases the hold after the screen is left', () => {
		const order: Array<string> = []

		registered_leave(
			() => {
				order.push('leave')
			},
			() => {
				order.push('release')
			},
		)()

		expect(order).toStrictEqual(['leave', 'release'])
	})

	it('releases the hold even when the screen fails to leave', () => {
		const release = vi.fn()
		const failure = new Error('the screen did not close')
		const run = registered_leave(() => {
			throw failure
		}, release)

		expect(run).toThrow(failure)
		expect(release).toHaveBeenCalledOnce()
	})

	it('leaves the registration to the live ports when there are no exits', () => {
		const live = { on_exit: vi.fn() } as unknown as Leaving[1]

		expect(run_board_cli.leaving(undefined, live, vi.fn())).toBe(live.on_exit)
	})
})

describe('run_board_output_hold.terminal', () => {
	it('writes to the stdout the hold found while everything else is held', () => {
		const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
		const release = run_board_output_hold.hold()

		try {
			run_board_output_hold.terminal.write('frame')
			process.stdout.write('stray')

			expect(out.mock.calls.map(([chunk]) => String(chunk))).toStrictEqual(['frame'])
		} finally {
			release()
		}
	})

	it('is the port the live board draws its frames through while held', () => {
		const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
		const release = run_board_output_hold.hold()

		try {
			run_board_cli.LIVE_PORTS.write('frame')
			process.stdout.write('stray')

			expect(out.mock.calls.map(([chunk]) => String(chunk))).toStrictEqual(['frame'])
		} finally {
			release()
		}
	})

	it('lets the bell of the sound player through while held', () => {
		const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
		const release = run_board_output_hold.hold()

		try {
			run_board_sound_player.play('x.wav', { platform: 'aix' })

			expect(out).toHaveBeenCalledExactlyOnceWith(run_board_sound_player.BEL)
		} finally {
			release()
		}
	})
})
