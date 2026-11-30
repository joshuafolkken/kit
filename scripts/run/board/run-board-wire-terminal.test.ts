import { describe, expect, it } from 'vitest'
import type { TerminalSize } from './run-board-fit'
import type { LocalRead } from './run-board-read'
import type { BoardGather } from './run-board-state'
import type { Theme } from './run-board-theme-defs'
import { run_board_tick } from './run-board-tick'
import { run_board_tick_shown } from './run-board-tick-shown'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_relay } from './run-board-wire-relay'

// joshuafolkken/kit#9182: the terminal drawn through the projection (`run-board-wire-terminal.ts`)
// draws, cell for cell, the frame the terminal drew from its own round before the wire, and a browser's
// tick on the round it reassembled draws the same frame again — in no theme and in each theme, wide and
// narrow, with a single run beside the run.

const { RICH, WITH_SINGLE, bare, frame_of, framed_round } = run_board_wire_fixture

interface Case {
	name: string
	local: LocalRead
	size: TerminalSize
	theme: Theme | undefined
}

const WIDE: TerminalSize = { columns: 140, rows: 60 }
const NARROW: TerminalSize = { columns: 50, rows: 16 }
const CASES: ReadonlyArray<Case> = [
	{ name: 'no theme, wide', local: RICH, size: WIDE, theme: undefined },
	{ name: 'no theme, narrow', local: RICH, size: NARROW, theme: undefined },
	{ name: 'a single run, no theme', local: WITH_SINGLE, size: WIDE, theme: undefined },
	{ name: 'a single run, trace', local: WITH_SINGLE, size: WIDE, theme: 'trace' },
	{ name: 'wopr', local: RICH, size: WIDE, theme: 'wopr' },
	{ name: 'flux, narrow', local: RICH, size: NARROW, theme: 'flux' },
]

// The round as the terminal's relay hands it to its draw.
async function relayed(round: BoardGather): Promise<BoardGather> {
	return await run_board_wire_relay.relayed(async () => round, bare)('background')
}

describe.each(CASES)('run_board_wire_terminal — $name', ({ local, size, theme }) => {
	it('draws through the projection the frame it drew from its own round', async () => {
		const round = await framed_round(local)
		const ports = { size: () => size, theme }
		const direct = await frame_of(round, run_board_tick.tick, ports)

		expect(direct.length).toBeGreaterThan(0)
		expect(await frame_of(await relayed(round), run_board_tick.tick, ports)).toBe(direct)
	})

	it('draws in a browser tick the frame the terminal draws', async () => {
		const round = await framed_round(local)
		const ports = { size: () => size, theme }
		const terminal = await frame_of(round, run_board_tick.tick, ports)

		expect(await frame_of(await relayed(round), run_board_tick_shown.tick, ports)).toBe(terminal)
	})
})

describe('run_board_wire_terminal — the single run crosses', () => {
	it('draws the single run beside the run, through the projection as before it', async () => {
		const round = await relayed(await framed_round(WITH_SINGLE))

		expect(round.display?.header.layout.singles).toHaveLength(1)
	})
})
