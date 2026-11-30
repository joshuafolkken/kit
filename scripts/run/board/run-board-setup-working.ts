import { run_event_stage } from '#scripts/run/event/run-event-stage'

// Whether the run's stage (`run-board-setup.ts` reads it) is one the run is working through, as the
// header draws it — apart from the event reads, so a board drawn where it is watched
// (joshuafolkken/kit#9182) draws it from the stage alone.

const { STAGE } = run_event_stage

// Only these stages depend on the judgment session owning the carry.
const SESSION_STAGES: ReadonlySet<string> = new Set([STAGE.JUDGING, STAGE.SESSION])

// Session stages describe the last hand-off even after its owner has returned the budget.
function is_working(setup: string | undefined, is_session_active: boolean | undefined): boolean {
	if (setup === undefined) return false

	return !SESSION_STAGES.has(setup) || is_session_active !== false
}

const run_board_setup_working = { SESSION_STAGES, is_working }

export { run_board_setup_working }
