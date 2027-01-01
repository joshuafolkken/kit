import { run_board_data } from '#scripts/run/board/run-board-data'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_gather } from '#scripts/run/board/run-board-gather'
import {
	run_board_state,
	type BoardGather,
	type BoardState,
} from '#scripts/run/board/run-board-state'
import { run_board_wire_fixture } from '#scripts/run/board/wire/run-board-wire-fixture'
import { describe, expect, it } from 'vitest'
import { run_board_tick_shown } from './run-board-tick-shown'

const { LOCAL, START, harness } = run_board_fixture
const { FRESH_DATA, FRESH_STATE } = run_board_state
const { tick } = run_board_tick_shown
const READ = run_board_gather.read_of(run_board_gather.FRESH_GATHER)
const POSTED = run_board_data.posted({ ...FRESH_DATA, run_started_ms: START })

interface Shown {
	state: BoardState
	frames: Array<string>
}

// One shown redraw of `round` over the fresh state, and the frames it wrote.
async function shown(round: BoardGather): Promise<Shown> {
	const board = harness(LOCAL, [])
	const state = await tick(FRESH_STATE, { ...board.ports, gather: async () => round })

	return { state, frames: board.frames }
}

describe('run_board_tick_shown.tick', () => {
	it('keeps the frame as it is for a round with no posted data', async () => {
		const { state, frames } = await shown({ ...READ, local: LOCAL })

		expect(state).toBe(FRESH_STATE)
		expect(frames).toStrictEqual([])
	})

	it('draws the frame with no run where the round carries none', async () => {
		const { state, frames } = await shown({ ...READ, local: undefined, data: POSTED })

		expect(frames).toHaveLength(1)
		expect(state).toMatchObject({ spots: [], sweep: undefined, run_started_ms: START })
	})

	it('draws the sessions at work where the round carries no run', async () => {
		const sessions = [{ id: 's1', name: 'kit-main', status: 'busy', status_ms: START, agents: [] }]
		const { frames } = await shown({ ...READ, local: undefined, data: POSTED, sessions })

		expect(frames.join('\n')).toContain('kit-main')
	})

	it('takes the data but draws nothing over a run with no display', async () => {
		const { state, frames } = await shown({ ...READ, local: LOCAL, data: POSTED })

		expect(frames).toStrictEqual([])
		expect(state).toMatchObject({ local: LOCAL, run_started_ms: START })
	})

	it('draws the display a worker assembled over the run', async () => {
		const round = await run_board_wire_fixture.framed_round()
		const frame = await run_board_wire_fixture.frame_of(round, tick)

		expect(round.display).toBeDefined()
		expect(frame).not.toBe('')
	})
})
