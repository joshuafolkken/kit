import { backlog_drive_after_merge } from '#scripts/backlog/backlog-drive-after-merge'
import { backlog_drive_parent_act } from '#scripts/backlog/backlog-drive-parent-act'
import type { TimelineEvent } from '#scripts/epic/epic-label-age'
import { NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { run_park_body } from '#scripts/run/park/run-park-body'
import { lane_stage_stats } from './lane-stage-stats'
import { lane_stats, type StatsWindow } from './lane-stats'
import { lane_stop_stats } from './lane-stop-stats'

// Why a wait on a person began and who ended it (joshuafolkken/kit#9485), read off the same issue
// timeline as the wait: `lane:stats`'s `park wait` table ranks the waits by cause and adopter.
//
// The adopter is `parent` when `backlog:drive`'s decision comment falls inside the wait, else `person`
// once it ended. A `needs-decision` wait's cause is the class of the last park comment before its end
// — the parent's act it recommends (`backlog-drive-parent-act.ts`), `recommended` for an option a
// parent takes, `person` for a pick a person must take, `no-pick` otherwise; any other stop's cause is
// its label.

type WaitAdopter = 'parent' | 'person'

interface WaitCause {
	cause: string
	adopter?: WaitAdopter
}

// A wait's place in its timeline: the `labeled` event and the event that ended it, or the length.
interface WaitSpan {
	from: number
	to: number
}

const COLUMNS = ['park wait', 'adopter', 'waits', 'wait median (min)', 'wait total (min)'] as const
const COMMENTED = 'commented'
const OPEN = 'open'

function comments(events: ReadonlyArray<TimelineEvent>): Array<string> {
	return events.flatMap((event) =>
		event.event === COMMENTED && typeof event.body === 'string' ? event.body : [],
	)
}

function park_cause(park: string | undefined): string {
	if (park === undefined) return 'no-pick'
	const act = backlog_drive_parent_act.pick(park)

	if (act !== undefined) return act.kind
	if (run_park_body.auto_pick(park) !== undefined) return 'recommended'

	return run_park_body.adoptable_pick(park) === undefined ? 'no-pick' : 'person'
}

function cause_of(label: string, events: ReadonlyArray<TimelineEvent>, span: WaitSpan): string {
	if (label !== NEEDS_DECISION_LABEL) return label

	return park_cause(
		comments(events.slice(0, span.to)).findLast((body) => run_park_body.is_park(body)),
	)
}

function adopter_of(inside: ReadonlyArray<string>, is_ended: boolean): WaitAdopter | undefined {
	const heading = backlog_drive_after_merge.DECISION_HEADING

	if (inside.some((body) => body.startsWith(heading))) return 'parent'

	return is_ended ? 'person' : undefined
}

// The cause and adopter of the wait `span` covers on `label`; `is_ended` says whether it was answered.
function classify(
	label: string,
	events: ReadonlyArray<TimelineEvent>,
	span: WaitSpan,
	is_ended: boolean,
): WaitCause {
	const cause = cause_of(label, events, span)
	const adopter = adopter_of(comments(events.slice(span.from + 1, span.to)), is_ended)

	return adopter === undefined ? { cause } : { cause, adopter }
}

interface CausedWait {
	at: string
	answered_at?: string
	cause?: string
	adopter?: WaitAdopter
}

function key_of(wait: CausedWait): string {
	return `${wait.cause ?? ''}\t${wait.adopter ?? OPEN}`
}

function ended_ms(waits: ReadonlyArray<CausedWait>): Array<number> {
	return waits.flatMap((wait) =>
		wait.answered_at === undefined ? [] : Date.parse(wait.answered_at) - Date.parse(wait.at),
	)
}

function row_of(key: string, waits: ReadonlyArray<CausedWait>): string {
	const of_key = waits.filter((wait) => key_of(wait) === key)
	const ended = ended_ms(of_key)

	return lane_stats.to_row([
		...key.split('\t'),
		String(of_key.length),
		lane_stage_stats.cell(lane_stats.median(ended)),
		lane_stage_stats.cell(lane_stop_stats.total(ended)),
	])
}

// One row per cause and adopter of the waits that began in `window`, sorted by cause then adopter.
function table(waits: ReadonlyArray<CausedWait>, window: StatsWindow): string {
	const caused = lane_stats.in_window(waits, window).filter((wait) => wait.cause !== undefined)
	const keys = [...new Set(caused.map((wait) => key_of(wait)))].toSorted((left, right) =>
		left.localeCompare(right),
	)

	return [
		lane_stats.to_row(COLUMNS),
		lane_stats.to_row(COLUMNS.map(() => '---')),
		...keys.map((key) => row_of(key, caused)),
	].join('\n')
}

const lane_park_wait_stats = { classify, table }

export type { WaitAdopter, WaitCause, WaitSpan }
export { lane_park_wait_stats }
