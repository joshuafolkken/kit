import { describe, expect, it } from 'vitest'
import { run_board_labels } from './run-board-labels'
import { run_board_layout_rows } from './run-board-layout-rows'
import type { BoardLayout, BoardRow } from './run-board-layout-types'
import { run_board_seat_lines, type SeatRoom } from './run-board-seat-lines'

const { NO_CANDIDATE, RESTART_PENDING, reasons_of } = run_board_seat_lines
const { WAIT_ICONS } = run_board_labels
const LIMIT = 3
const REFUSAL = '#6242: lane:open refused: unreadable .env'
const HOLD = 'offer:wait:blocked'
const HOLD_TEXT = 'every queued issue is blocked'

function queued_row(extra: Partial<BoardRow> = {}): BoardRow {
	return {
		number: 6529,
		title: 'queued',
		kind: undefined,
		state: 'waiting',
		status: undefined,
		waits: [],
		...extra,
	}
}

function queued(rows: ReadonlyArray<BoardRow>): BoardLayout {
	return {
		...run_board_layout_rows.EMPTY_LAYOUT,
		queued: rows.map((row) => ({ kind: 'row', row })),
	}
}

function room(extra: Partial<SeatRoom>): SeatRoom {
	return { seats: {}, lane_limit: LIMIT, occupied_count: 1, layout: queued([]), ...extra }
}

describe('run_board_seat_lines.reasons_of — one line per free seat', () => {
	it('names the refusal on the first free seat and the idle reason on the rest', () => {
		expect(reasons_of(room({ seats: { refusal: REFUSAL } }))).toStrictEqual([
			`blocked: ${REFUSAL}`,
			NO_CANDIDATE,
		])
	})

	it.each([
		{ name: 'the seats are unread', extra: { seats: undefined } },
		{ name: 'every seat is held', extra: { occupied_count: LIMIT } },
		{ name: 'the limit is unread', extra: { lane_limit: undefined } },
	])('draws no line when $name', ({ extra }) => {
		expect(reasons_of(room(extra))).toStrictEqual([])
	})
})

describe('run_board_seat_lines.reasons_of — whether a queued row could take a seat', () => {
	it('draws no line for a seat a runnable row is about to take', () => {
		const layout = queued([queued_row({ reason: { icon: WAIT_ICONS.lane, value: '1/3' } })])

		expect(reasons_of(room({ layout }))).toStrictEqual([])
	})

	it('says held, the hold as a sentence, where a runnable row waits on it', () => {
		const layout = queued([queued_row()])

		expect(reasons_of(room({ seats: { hold: HOLD }, layout }))).toStrictEqual([
			`held — ${HOLD_TEXT}`,
			`held — ${HOLD_TEXT}`,
		])
	})

	it('says the driver restart is pending at the time window', () => {
		const layout = queued([queued_row()])
		const [line] = reasons_of(room({ seats: { hold: 'hand-back:window' }, layout }))

		expect(line).toContain(`${RESTART_PENDING} — `)
	})

	it('counts no blocked, stalled or decision row as a candidate', () => {
		const layout = queued([
			queued_row({ waits: ['#1'] }),
			queued_row({ state: 'stopped' }),
			queued_row({ reason: { icon: WAIT_ICONS.held } }),
		])

		expect(reasons_of(room({ seats: { hold: HOLD }, layout }))).toStrictEqual([
			`${NO_CANDIDATE} — ${HOLD_TEXT}`,
			`${NO_CANDIDATE} — ${HOLD_TEXT}`,
		])
	})
})
