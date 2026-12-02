import { git_directory } from '#scripts/discovery/git-directory'
import type { CarryRead } from '#scripts/run/carry/run-carry'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_read } from './run-board-read'
import { run_board_read_fixture } from './run-board-read-fixture'
import { run_board_records } from './run-board-records'
import { run_board_ship_stop } from './run-board-ship-stop'

// joshuafolkken/kit#9308: a handed-off lane whose detached ship stopped holds nothing, so its row is
// drawn from the ship's result.

const { REPOSITORY, arrange } = run_board_read_fixture
const NONE: CarryRead = { kind: 'none' }
const ISSUE = 9308
const STOPPED_MS = Date.parse('2026-12-01T09:00:00.000Z')

afterEach(() => vi.restoreAllMocks())

describe('run_board_read.read_local for a lane whose detached ship stopped', () => {
	it('draws the ship’s stopped row, read against the repository directory', async () => {
		const stopped = {
			invocation: `fullrun #${String(ISSUE)}`,
			started_ms: STOPPED_MS,
			ended_ms: STOPPED_MS,
		}

		arrange(NONE, undefined)
		vi.spyOn(run_board_records, 'read_records').mockReturnValue([
			{ issue: String(ISSUE), state: 'running', changed_at: 'x', changed_by: 'run:entry' },
		])
		vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(undefined)
		const ship_stop = vi.spyOn(run_board_ship_stop, 'span_of').mockReturnValue(stopped)

		const local = await run_board_read.read_local()

		expect(local?.stopped_single).toMatchObject({ command: 'fullrun', issue: ISSUE })
		expect(ship_stop).toHaveBeenCalledWith(
			expect.objectContaining({ issue: String(ISSUE) }),
			REPOSITORY,
			[],
		)
	})
})
