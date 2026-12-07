import { stripVTControlCharacters } from 'node:util'
import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_web_ports } from '#scripts/run/board/web/run-board-web-ports'
import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import { describe, expect, it } from 'vitest'

// joshuafolkken/kit#9436: a board with no open moment of its own — the browser's — draws the saved moment
// the server sent, not one judged against the page's load.

const { START } = run_board_fixture
const READ_MS = START - 1000

// The frame a board with no open moment writes over a display whose plan was read before `START`, with
// the saved moment the server sent, if any.
async function framed(plan_saved_ms: number | undefined): Promise<string> {
	const round = await run_board_wire_fixture.framed_round()
	if (round.display === undefined) throw new Error('the worker posted no display')
	const header = { ...round.display.header, plan_fetched_ms: READ_MS, plan_saved_ms }
	const display: BoardDisplay = { ...round.display, header }
	// The page opened after the plan was read, as it does on a long-running server.
	const frame = await run_board_wire_fixture.frame_of(
		{ ...round, display },
		run_board_web_ports.unjudged_tick,
		{ opened_ms: START },
	)

	return stripVTControlCharacters(frame)
}

describe('run_board_tick_shown.tick saved plan', () => {
	it('says no 🕘 where the server sent no saved moment', async () => {
		expect(await framed(undefined)).not.toContain('🕘')
	})

	it('says 🕘 where the server sent the saved moment', async () => {
		expect(await framed(READ_MS)).toContain('🕘')
	})
})
