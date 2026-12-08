import { agent_role_profile } from '#scripts/agent/agent-role-profile'
import { issue_cite, type IssueCiter } from '#scripts/issue/issue-cite'
import { session_cite } from '#scripts/issue/session-cite'
import { run_liveness } from '#scripts/run/liveness/run-liveness'
import type { LaneInfo } from './lane-registry'

// What a person reads when they ask what is open.
//
// The dev and preview ports are the ones the registry already resolved through `ports/index.js`
// when it read each lane's `.env`, so the numbers printed here are the same ones `josh port` and
// `playwright.config.ts` resolve inside the lane — nothing recomputes them, so there is no second
// formula for the two to disagree over.

const NO_LANES = 'No lanes are open.'
const OPEN_STATE = 'open'
// A registration whose work tree is gone: what an interruption leaves, and what `lane:prune` clears.
const STRANDED_STATE = 'stranded'
// A live lane whose `.env` cannot be read. It is shown rather than hidden, because it is what stops
// the next `lane:open` — a state nobody could see would look like an unexplained refusal.
const UNREADABLE_STATE = 'unreadable'
const STARTING_STATE = 'starting'
const UNKNOWN_VALUE = '-'
const COLUMN_SEPARATOR = '  '

function seat_state(lane: LaneInfo): string {
	if (lane.is_starting === true) return STARTING_STATE
	if (lane.seat_held === false) return 'seat released'

	return lane.seat === undefined ? UNREADABLE_STATE : OPEN_STATE
}

function lane_state(lane: LaneInfo): string {
	if (lane.is_stranded) return STRANDED_STATE

	return lane.seat_problem ?? seat_state(lane)
}

function value_or_unknown(value: number | undefined): string {
	return value === undefined ? UNKNOWN_VALUE : String(value)
}

// The recorded output path goes last and is labelled, so it is told apart from the directory beside
// it. A lane that records none prints `output -` rather than nothing at
// all: a session that did not open the lane has to be able to see that the record is missing, not
// read a shorter row as one field it failed to notice.
function output_column(output: string | undefined): string {
	return `output ${output ?? UNKNOWN_VALUE}`
}

function profile_column(lane: LaneInfo): string {
	return `profile ${lane.profile === undefined ? UNKNOWN_VALUE : agent_role_profile.describe(lane.profile)}`
}

function event_column(lane: LaneInfo): string {
	if (lane.output === undefined) return 'agent -'
	const state = run_liveness.describe_agent_state(lane.output)

	return state ?? 'agent -'
}

// The plain `#N`, for a caller that could not read the repository the issue would link into.
const PLAIN_CITE: IssueCiter = issue_cite.citer(undefined, new Map())

// The issue leads as a citation: a lane status report copies this row, and a
// bare `#N` copied into it is what the Stop guard sends back.
function describe_lane(lane: LaneInfo, cite: IssueCiter = PLAIN_CITE): string {
	return [
		cite(lane.issue),
		`seat ${value_or_unknown(lane.seat)}`,
		`dev ${value_or_unknown(lane.development_port)}`,
		`preview ${value_or_unknown(lane.preview_port)}`,
		lane.branch,
		lane_state(lane),
		lane.directory,
		output_column(lane.output),
		profile_column(lane),
		event_column(lane),
	].join(COLUMN_SEPARATOR)
}

function describe_lanes(lanes: ReadonlyArray<LaneInfo>, cite: IssueCiter = PLAIN_CITE): string {
	if (lanes.length === 0) return NO_LANES

	return lanes.map((lane) => describe_lane(lane, cite)).join('\n')
}

function describe_ports(lane: LaneInfo): string {
	if (lane.seat === undefined) return 'no lane seat could be read'

	return `seat ${String(lane.seat)}, dev ${value_or_unknown(lane.development_port)}, preview ${value_or_unknown(lane.preview_port)}`
}

// The one-line confirmation a person reads on standard error while standard output carries the
// directory alone, so `dir=$(pnpm josh lane:open 1490)` stays usable.
function describe_opened(lane: LaneInfo): string {
	return `Opened a lane for ${session_cite.issue(lane.issue)} on ${lane.branch}: ${describe_ports(lane)}.`
}

const lane_report = {
	NO_LANES,
	OPEN_STATE,
	STRANDED_STATE,
	UNREADABLE_STATE,
	describe_lane,
	describe_lanes,
	describe_opened,
	lane_state,
}

export { lane_report }
