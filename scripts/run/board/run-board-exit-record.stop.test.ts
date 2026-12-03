import { describe, expect, it, vi } from 'vitest'
import { run_board_exit_fixture } from './run-board-exit-fixture'

const { fixture, watching } = run_board_exit_fixture
const FAILURE = 1
const SIGHUP_CODE = 129
const SIGINT_CODE = 130
const SIGTERM_CODE = 143
// Past the guard's 1s `STOP_WAIT_MS`, for a stop that never settles.
const HANG_WAIT_MS = 3000
const SIGNALS = [
	['SIGINT', SIGINT_CODE],
	['SIGTERM', SIGTERM_CODE],
	['SIGHUP', SIGHUP_CODE],
] as const

interface Gate {
	stop: () => Promise<void>
	open: () => void
	calls: Array<string>
}

// A stop that settles only when `open` is called, each call to it counted.
function gate(): Gate {
	const calls: Array<string> = []
	const held: { open: () => void } = { open: () => undefined }
	const opened = new Promise<void>((resolve) => {
		held.open = resolve
	})

	return {
		stop: async () => {
			calls.push('stop')
			await opened
		},
		open: () => {
			held.open()
		},
		calls,
	}
}

describe('run_board_exit_record on_stop, a clean signal', () => {
	it.each(SIGNALS)('%s waits for the stop, then exits with %i', async (signal, code) => {
		const board = fixture()
		const stopping = gate()

		watching(board).on_stop(stopping.stop)
		board.process.emit(signal, signal)

		expect(stopping.calls).toStrictEqual(['stop'])
		expect(board.exits).toStrictEqual([])
		stopping.open()
		await vi.waitFor(() => {
			expect(board.exits).toStrictEqual([code])
		})
	})

	it('exits at once where no stop is registered', () => {
		const board = fixture()

		watching(board)
		board.process.emit('SIGINT', 'SIGINT')

		expect(board.exits).toStrictEqual([SIGINT_CODE])
	})

	it('exits at once on a second signal while the stop runs, the stop run once', () => {
		const board = fixture()
		const stopping = gate()

		watching(board).on_stop(stopping.stop)
		board.process.emit('SIGINT', 'SIGINT')
		board.process.emit('SIGINT', 'SIGINT')

		expect(board.exits).toStrictEqual([SIGINT_CODE])
		expect(stopping.calls).toStrictEqual(['stop'])
	})
})

describe('run_board_exit_record on_stop, a stop that fails', () => {
	it('exits after the wait when the stop hangs', async () => {
		const board = fixture()

		watching(board).on_stop(gate().stop)
		board.process.emit('SIGTERM', 'SIGTERM')

		expect(board.exits).toStrictEqual([])
		await vi.waitFor(
			() => {
				expect(board.exits).toStrictEqual([SIGTERM_CODE])
			},
			{ timeout: HANG_WAIT_MS },
		)
	})

	it('still exits when the stop rejects', async () => {
		const board = fixture()

		watching(board).on_stop(async () => {
			await Promise.reject(new Error('socket gone'))
		})
		board.process.emit('SIGHUP', 'SIGHUP')

		await vi.waitFor(() => {
			expect(board.exits).toStrictEqual([SIGHUP_CODE])
		})
	})
})

describe('run_board_exit_record on_stop, what does not stop', () => {
	it('exits at once on an uncaught error, never running the stop', () => {
		const board = fixture()
		const stopping = gate()

		watching(board).on_stop(stopping.stop)
		board.process.emit('uncaughtException', new Error('lost'))

		expect(board.exits).toStrictEqual([FAILURE])
		expect(stopping.calls).toStrictEqual([])
	})

	it('forgets its stops on release', () => {
		const board = fixture()
		const stopping = gate()
		const guard = watching(board)

		guard.on_stop(stopping.stop)
		guard.release()
		guard.on_exit(() => {
			board.leaves.push('again')
		})
		board.process.emit('SIGINT', 'SIGINT')

		expect(board.exits).toStrictEqual([SIGINT_CODE])
		expect(stopping.calls).toStrictEqual([])
	})
})
