// The words of a run's setup stages, apart from the steps that write them (`run-event-setup.ts`) so a
// reader that only names a stage — `run:board`'s labels, drawn in a browser too
// (joshuafolkken/kit#9182) — imports no more than the words.

const STAGE = {
	// `josh backlogrun` started the parent session, which is reading its procedure.
	STARTING: 'starting session',
	// `run:carry --begin` claimed the run, and the parent is planning it.
	PLANNING: 'planning',
	// The supervisor took the run over from the parent and is asking for the first offer.
	HANDING_OFF: 'handing off',
	// No child is runnable; maintenance may still be finishing before the replaceable drain.
	WATCHING: 'watching',
	// The driver answered something only a session can act on — an untriaged child, an epic left to a
	// person — and the supervisor is waking one. The next hand-off replaces it.
	JUDGING: 'waiting on judgment',
	// The supervisor started that session, which is now acting on the driver's answer. It is detached, so
	// its end is the supervisor's next hand-off, which replaces this.
	SESSION: 'judgment session running',
	// The driver read a drain owing the retrospective and is waiting on the retrospective unit it
	// started (joshuafolkken/kit#6745). The unit's end is the driver's next stage, which replaces this.
	RETROSPECTIVE: 'retrospective',
	// The driver's launch of a lane returned without a child: no lane was free to open, or a step after
	// the open failed. Written through `no_child`, naming its issue, so it ends that lane's stage alone
	// while the pass's other launches run on (joshuafolkken/kit#5519).
	NO_CHILD: 'no child launched',
} as const

const OPENING = 'opening lane'
const INSTALLING = 'installing dependencies'
const DISPATCHING = 'dispatching'
// The stages of one lane's launch, in the order a lane passes them.
const LANE_STAGE = { OPENING, INSTALLING, DISPATCHING } as const

const run_event_stage = { LANE_STAGE, STAGE }

export { run_event_stage }
