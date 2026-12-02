import { describe, expect, it, vi } from 'vitest'
import { run_board_cli } from './run-board-cli'

// joshuafolkken/kit#9299: the terminal's live board starts its gather worker before its screen opens;
// a board built otherwise starts none until its first redraw.

const worker_spawn = vi.hoisted(() =>
	vi.fn(function create_worker() {
		return { on: vi.fn(), unref: vi.fn() }
	}),
)

vi.mock('node:worker_threads', () => ({ Worker: worker_spawn }))

describe('run_board_cli.live_ports started worker', () => {
	it('spawns no worker for a live board not started, nor for a single frame', () => {
		worker_spawn.mockClear()
		run_board_cli.live_ports(true)
		run_board_cli.live_ports(false)

		expect(worker_spawn).not.toHaveBeenCalled()
	})

	it('spawns the worker of a started live board at once', () => {
		worker_spawn.mockClear()
		run_board_cli.live_ports(true, undefined, true)

		expect(worker_spawn).toHaveBeenCalledOnce()
	})
})
