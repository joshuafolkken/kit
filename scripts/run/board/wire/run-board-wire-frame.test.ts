import type { BoardDisplay } from '#scripts/run/board/run-board-display'
import { describe, expect, it } from 'vitest'
import { run_board_wire_fields } from './run-board-wire-fields'
import { run_board_wire_fixture } from './run-board-wire-fixture'
import { run_board_wire_frame, type WireFrame } from './run-board-wire-frame'

// joshuafolkken/kit#9182: a frame laid flat for the wire — the header's own fields at the top, the
// plan's under `plan`, the lanes' under `lanes` — and read back as it was laid.

const { HEADER_SENT, picked } = run_board_wire_fields
const { bare, framed_round } = run_board_wire_fixture
const { display_in, frame_of, is_every_field_placed } = run_board_wire_frame
const SECRET = '/Users/someone/kit'
const MASKED = '~/kit'

function mask(text: string): string {
	return text.split(SECRET).join(MASKED)
}

async function display(): Promise<BoardDisplay> {
	const round = await framed_round()

	if (round.display === undefined) throw new Error('the round carries no frame')

	return round.display
}

// The frame as it crosses the wire, its undefined fields left out.
function sent(frame: WireFrame): WireFrame {
	return run_board_wire_fixture.crossed(frame) as WireFrame
}

describe('run_board_wire_frame.frame_of', () => {
	it('lays the plan’s and the lanes’ fields under their own names', async () => {
		const shown = await display()
		const { header } = shown
		const frame = frame_of(shown, bare)

		expect(frame.plan).toMatchObject({ is_read: shown.is_planned, saved_ms: header.plan_saved_ms })
		expect(frame.lanes).toMatchObject({
			limit: header.lane_limit,
			occupied: header.occupied_count,
		})
		expect(frame.run_name).toBe(header.run_name)
	})

	it('masks the plan error as the board masks a path', async () => {
		const shown = await display()
		const failed = { ...shown, header: { ...shown.header, plan_error: `read ${SECRET} failed` } }

		expect(frame_of(failed, mask).plan.error).toBe(`read ${MASKED} failed`)
	})

	it('gives every field the allow-list sends a place', () => {
		expect(is_every_field_placed).toBe(true)
	})
})

describe('run_board_wire_frame.display_in', () => {
	it('reads every sent header field back as it was laid, across JSON', async () => {
		const shown = await display()
		const back = display_in(sent(frame_of(shown, bare)))

		expect(picked(back.header, HEADER_SENT)).toEqual(picked(shown.header, HEADER_SENT))
	})

	it('reads the frame’s own lists and whether the plan was read back', async () => {
		const shown = await display()
		const back = display_in(sent(frame_of(shown, bare)))
		const lists = ['notes', 'resume', 'thanks', 'pinned', 'throughput', 'is_planned'] as const

		expect(picked(back, lists)).toEqual(picked(shown, lists))
	})
})
