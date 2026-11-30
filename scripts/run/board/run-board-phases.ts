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

const run_board_phases = { LAUNCHED_PHASE, PHASES }

export { run_board_phases }
export type { Phase }
