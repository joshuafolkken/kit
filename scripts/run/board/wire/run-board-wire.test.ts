import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import type { BoardGather } from '#scripts/run/board/run-board-state'
import { describe, expect, it } from 'vitest'
import { run_board_wire, type WireRound } from './run-board-wire'
import { run_board_wire_fields } from './run-board-wire-fields'
import { run_board_wire_fixture } from './run-board-wire-fixture'

// joshuafolkken/kit#9182: a round projected, sent as JSON text and reassembled is the display data it
// was projected from — but the moment, which every drawer stamps its own.

const { HEADER_SENT, picked } = run_board_wire_fields
const { bare, framed_round } = run_board_wire_fixture
const CUE_ROUND = 7
const SECRET = '/Users/someone/kit'
const MASKED = '~/kit'
const AGENT = { id: 'a1', type: 'producer', description: 'Build it', started_ms: 2, wrote_ms: 3 }
const SESSIONS = [{ id: 's1', name: 'kit-main', status: 'busy', status_ms: 1, agents: [AGENT] }]

function across(round: BoardGather, cue?: WireRound['cue']): WireRound {
	const text = JSON.stringify(run_board_wire.project(round, cue, bare))

	return JSON.parse(text) as WireRound
}

function mask(text: string): string {
	return text.split(SECRET).join(MASKED)
}

function shown(round: BoardGather): BoardDisplay {
	if (round.display === undefined) throw new Error('the round carries no frame')

	return round.display
}

describe('run_board_wire — the display data comes back as it went', () => {
	it('reassembles every sent header field as it was projected', async () => {
		const round = await framed_round()
		const back = run_board_wire.reassemble(across(round), undefined)

		expect(picked(shown(back).header, HEADER_SENT)).toEqual(
			picked(shown(round).header, HEADER_SENT),
		)
	})

	it('reassembles the frame lists and the machine read as they were', async () => {
		const round = await framed_round()
		const back = run_board_wire.reassemble(across(round), undefined)
		const lists = ['notes', 'resume', 'thanks', 'pinned', 'throughput', 'is_planned'] as const

		// An `undefined` field crosses left out, which `toEqual` reads as the same.
		expect(picked(shown(back), lists)).toEqual(picked(shown(round), lists))
		expect(shown(back).header.machine).toEqual(shown(round).header.machine)
		expect(back.budget_waits).toStrictEqual(round.budget_waits)
		expect(back.data?.run_started_ms).toBe(round.data?.run_started_ms)
	})

	it('carries the sessions and their agents, on the round and its frame', async () => {
		const back = run_board_wire.reassemble(
			across({ ...(await framed_round()), sessions: SESSIONS }),
			undefined,
		)

		expect(back.sessions).toStrictEqual(SESSIONS)
		expect(shown(back).header.sessions).toStrictEqual(SESSIONS)
	})

	it('carries no moment: the reassembled header waits for the draw to stamp one', async () => {
		const back = run_board_wire.reassemble(across(await framed_round()), undefined)

		expect(shown(back).header.now_ms).toBe(0)
		expect(shown(back).carried).toStrictEqual({
			sound_snapshot: undefined,
			sound_pending: undefined,
			notice: undefined,
		})
	})
})

// joshuafolkken/kit#9263: the board keeps its view across a claim by the start the run had before it.
describe('run_board_wire — the start before the claim', () => {
	it('crosses beside the run’s own start', async () => {
		const { data, ...round } = await framed_round()

		if (data === undefined) throw new Error('the round carries no data')
		const claimed = { ...data, run_started_ms: 2, starting_ms: 1 }
		const back = run_board_wire.reassemble(across({ ...round, data: claimed }), undefined)

		expect(back.data).toMatchObject({ run_started_ms: 2, starting_ms: 1 })
	})
})

describe('run_board_wire — what crosses beside the frame', () => {
	it('says a round no worker posted as not posted, and reads it back with no data', async () => {
		const read: BoardGather = { ...(await framed_round()), data: undefined, display: undefined }
		const wire = across(read)

		expect(wire.is_posted).toBe(false)
		expect(run_board_wire.reassemble(wire, undefined)).not.toHaveProperty('data')
	})

	it('sounds the cue the receiver hands in, the projection carrying its count', async () => {
		const wire = across(await framed_round(), { name: 'launch', round: CUE_ROUND })

		expect(wire.cue).toStrictEqual({ name: 'launch', round: CUE_ROUND })
		expect(run_board_wire.reassemble(wire, 'launch').display?.cue).toBe('launch')
		expect(run_board_wire.reassemble(wire, undefined).display?.cue).toBeUndefined()
	})

	it('masks a read error as the board masks a path', async () => {
		const round = { ...(await framed_round()), read_error: `failed at ${SECRET}` }

		expect(run_board_wire.project(round, undefined, mask).read_error).toBe(`failed at ${MASKED}`)
	})
})
