import { run_board_data } from '#scripts/run/board/run-board-data'
import { run_board_fit, type SectionKey } from '#scripts/run/board/run-board-fit'
import { run_board_fixture } from '#scripts/run/board/run-board-fixture'
import { run_board_gather } from '#scripts/run/board/run-board-gather'
import { run_board_hit } from '#scripts/run/board/run-board-hit'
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

// One shown redraw of `round` over `from`, and the frames it wrote.
async function shown(round: BoardGather, from: BoardState = FRESH_STATE): Promise<Shown> {
	const board = harness(LOCAL, [])
	const state = await tick(from, { ...board.ports, gather: async () => round })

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

describe('run_board_tick_shown.tick sessions with no run', () => {
	const sessions = [{ id: 's1', name: 'kit-main', status: 'busy', status_ms: START, agents: [] }]
	const round = { ...READ, local: undefined, data: POSTED, sessions }

	it('draws the sessions at work', async () => {
		const { frames } = await shown(round)

		expect(frames.join('\n')).toContain('kit-main')
	})

	it('turns a busy session’s spinner between redraws, and nothing on a still frame', async () => {
		const live = await shown(round)
		const board = harness(LOCAL, [])
		const ports = { ...board.ports, is_tty: false, gather: async () => round }
		const still = await tick(FRESH_STATE, ports)
		const lines = live.frames.join('').split('\n')
		const row = 1 + lines.findIndex((line) => line.includes('kit-main'))

		expect(live.state.spots).toMatchObject([{ row, column: 1 + run_board_fit.ROW_INDENT.length }])
		expect(still.spots).toStrictEqual([])
	})

	it('keeps no keyed lane row of the run’s last frame', async () => {
		const keyed = [{ key: 'lanes:1', index: 4, row: 5, text: '  #1', prefix_columns: 2 }]
		const { state } = await shown(round, { ...FRESH_STATE, keyed })

		expect(state.keyed).toBeUndefined()
	})

	it('folds the agents section on a click on its heading', async () => {
		const hits = run_board_hit.holder_of()
		const board = harness(LOCAL, [])
		const pane = { size: () => ({ columns: 120, rows: 40 }), folded: () => new Set<SectionKey>() }

		await tick(FRESH_STATE, { ...board.ports, ...pane, hits, gather: async () => round })
		const lines = board.frames.join('').split('\n')
		const row = 1 + lines.findIndex((line) => line.includes('🤖 agents'))

		expect(row).toBeGreaterThan(0)
		expect(run_board_hit.action_at(hits.current, { row, column: 1 })).toBe('g')
	})
})
