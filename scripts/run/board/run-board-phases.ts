// The phases a lane child passes, in order (`run-board-phase.ts` reads them off the events), apart
// from the event reads so a board drawn where it is watched (joshuafolkken/kit#9182) names a phase
// without the stream.

const PHASES = [
	'investigate',
	'plan',
	'implement',
	'ship',
	'sync',
	'review',
	'gate',
	'commit',
	'round_two',
	'followup',
	'report',
	'failed',
] as const

type Phase = (typeof PHASES)[number]

// A launched child is investigating until a later record says otherwise — no event marks the start.
const LAUNCHED_PHASE: Phase = 'investigate'

// The gate and review `run:chain` reaches before the ship launch share their names with the ship's own
// stages; with no `ship` since the last `implement` they are the self-check before it, so the ship's
// usual times and its later phases do not read them (joshuafolkken/kit#9428).
const PRE_SHIP_PHASES: ReadonlySet<Phase | undefined> = new Set(['gate', 'review'])

function is_pre_ship(track: ReadonlyArray<Phase>): boolean {
	if (!PRE_SHIP_PHASES.has(track.at(-1))) return false

	return !track.slice(track.lastIndexOf('implement') + 1).includes('ship')
}

const run_board_phases = { LAUNCHED_PHASE, PHASES, is_pre_ship }

export { run_board_phases }
export type { Phase }
