import { run_event_kind } from '#scripts/run/event/run-event-kind'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import type { HoldCause } from '#scripts/run/merge/run-merge-usage-limit'
import { run_board_seat_lines, type SeatRead } from './run-board-seat-lines'
import { run_board_setup } from './run-board-setup'

// Why a lane seat stands empty (joshuafolkken/kit#6538): the newest launch's refusal, read off the
// events, with the driver's open ledger hold. `run-board-seat-lines.ts` draws the seat lines from it.

const KIND = run_event_kind.EVENT_KIND
const { STAGE } = run_event_setup

function is_launch_result(event: RunEvent): boolean {
	return event.kind === KIND.CHILD_LAUNCH || run_board_setup.is_refusal(event)
}

function read_of(
	events: ReadonlyArray<RunEvent>,
	hold: string | undefined,
	cause?: HoldCause,
): SeatRead {
	const last = events.findLast((event) => is_launch_result(event))
	const refusal =
		last !== undefined && run_board_setup.is_refusal(last)
			? last.text.slice(STAGE.NO_CHILD.length).trim()
			: undefined

	return { refusal, hold, cause }
}

const run_board_seat = { ...run_board_seat_lines, read_of }

export { run_board_seat }
export { type SeatRead, type SeatRoom } from './run-board-seat-lines'
