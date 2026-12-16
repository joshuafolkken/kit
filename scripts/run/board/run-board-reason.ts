import { backlog_overlap } from '#scripts/backlog/backlog-overlap'
import { epic_graph, type EpicChild } from '#scripts/epic/epic-graph'
import { epic_solo, type Labelled, type SoloQueue } from '#scripts/epic/epic-solo'
import { epic_triage } from '#scripts/epic/epic-triage'
import { has_label_name, has_parked_label, IN_PROGRESS_LABEL } from '#scripts/issue/issue-labels'
import { issue_not_before } from '#scripts/issue/issue-not-before'
import { issue_observation_gate } from '#scripts/issue/issue-observation-gate'
import { issue_pickup_refusal } from '#scripts/issue/issue-pickup-refusal'
import { issue_release_gate } from '#scripts/issue/issue-release-gate'
import { issue_run_hold } from '#scripts/issue/issue-run-hold'
import { issue_sample_gate } from '#scripts/issue/issue-sample-gate'
import { lane_capacity, type LaneAnswer } from '#scripts/lane/lane-capacity'
import type { RunCarry } from '#scripts/run/carry/run-carry'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import type { RunEvent } from '#scripts/run/event/run-event-stream'
import type { HoldCause } from '#scripts/run/merge/run-merge-usage-limit'
import { run_board_human_merge } from './run-board-human-merge'
import { run_board_labels } from './run-board-labels'
import { run_board_layout, type Overlay, type ReasonOf, type RowReason } from './run-board-layout'
import { run_board_layout_order } from './run-board-layout-order'
import { run_board_machine_line, type MachineGauges } from './run-board-machine-line'
import { run_board_planning, type Planning } from './run-board-planning'
import { run_board_publication } from './run-board-publication'
import { run_board_setup } from './run-board-setup'
import type { ItemStatus } from './run-board-status'

// Why each waiting row waits — pure, so the reasons are tested apart from the screen. Each is one
// `RowReason` its row only draws (joshuafolkken/kit#4288): an icon, the condition column's value and
// what follows the title. A row whose lane is being opened leads with the stage that lane is at; any
// other with what `backlog:next` would answer for it, read off the same rules — after the row a
// planning run is for, which says so (`run-board-planning.ts`): `epic_triage` for an untriaged issue, `epic_solo` for a running `run:solo` issue, a
// waiting one and the rows behind it, `backlog_overlap` for a declared path a running issue holds,
// the lane limit for a full pool. A start time the body declares and the clock has not reached
// (`issue-not-before.ts`) comes before the pool's reasons, since the pickup never offers the row
// until then; it reads in the local time every other time on the board does (#4017). A blocker
// leads its row with `🔗`; a row that nobody has judged leads with ❓ even where it is blocked, since
// judging it is what a person can do meanwhile.

const { LANE_STAGE } = run_event_setup
const { HEADER_ICONS, STAGE_ICONS, WAIT_ICONS } = run_board_labels
const NO_FREE_LANES = 0
const FIRST_ONLY = 1

// The stages a lane's launch passes, each leading its row with its own icon.
const LANE_STAGES: ReadonlyArray<string> = [
	LANE_STAGE.OPENING,
	LANE_STAGE.INSTALLING,
	LANE_STAGE.DISPATCHING,
]

// What the reasons are read from, beside the plan and the statuses a layout is drawn from.
interface ReasonRead extends Overlay {
	events: ReadonlyArray<RunEvent>
	// How many more lanes the limit allows; `undefined` where it could not be read.
	free_lanes: number | undefined
	// How many lanes hold a place under the limit, counted after `🧵`.
	occupied_count?: number | undefined
	lane_capacity?: LaneAnswer | undefined
	// The limit those lanes fill; `undefined` where it could not be read.
	lane_limit?: number | undefined
	// The reset a Claude usage limit holds launches until (`run-merge-usage-limit.ts`), if one does.
	usage_reset_ms?: number | undefined
	// What that hold is for — an authentication failure's recheck or a usage limit's reset.
	usage_cause?: HoldCause | undefined
	// The driver holds its offered issue for memory (`backlog-drive-memory.ts`).
	is_memory_held?: boolean | undefined
	// The machine's latest gauges, the figures a memory hold names.
	gauges?: MachineGauges | undefined
	// The run's record, whose declared order holds the issues declared after one in flight.
	carry?: RunCarry | undefined
	// A stopped run opens no lane, so a stage its stream ends on is not one any lane is at.
	is_stopped: boolean
	// The board's clock, which a declared start time is weighed against.
	now_ms: number
}

// What every row of one layout is weighed against, read once.
interface Pool {
	running: ReadonlyArray<number>
	// Who holds declared paths as `backlog:next` reads it: `running` and every unparked `in-progress` issue.
	overlap_holders: ReadonlyArray<number>
	// The issues the classifier withholds for a person (`epic-outside-blocker.ts`'s `human`).
	withheld: ReadonlySet<number>
	// The row the run's planning is for, while the run plans (`run-board-planning.ts`).
	planning: Planning | undefined
	// The first `run:solo` candidate and the candidates behind it (`epic-solo.ts`), if any.
	solo: SoloQueue | undefined
	// The running or parked `run:solo` issue that lets nothing new start (`epic_solo.holder_of`), if any.
	solo_holder: number | undefined
}

function stage_icon(text: string): string | undefined {
	const stage = LANE_STAGES.find((name) => text.startsWith(name))

	return stage === undefined ? undefined : STAGE_ICONS[stage]
}

function stage_of(child: EpicChild, read: ReasonRead): RowReason | undefined {
	const stage = read.is_stopped ? undefined : run_board_setup.lane_stage(read.events, child.number)
	const icon = stage === undefined ? undefined : stage_icon(stage.text)

	if (stage === undefined || icon === undefined) return undefined

	return { icon, since_ms: stage.at_ms }
}

function is_untriaged_candidate(child: EpicChild, read: ReasonRead): boolean {
	return (
		!epic_triage.is_triaged(child) &&
		issue_not_before.is_due(child.body, read.now_ms) &&
		!run_board_layout.is_blocked(child, read)
	)
}

// A child whose lane stands with no one in it still holds the paths it declared, as its open lane does.
function holds_paths(status: ItemStatus): boolean {
	return status.state === 'running' || status.lane !== undefined
}

function running_of(read: ReasonRead): Array<number> {
	return [...read.statuses].filter(([, status]) => holds_paths(status)).map(([issue]) => issue)
}

// A waiting row the pool could offer: judged, due, and with no blocker standing — a start time not yet
// reached keeps a row out of `backlog:next`'s candidates, so it holds nothing behind it.
function is_candidate(child: EpicChild, read: ReasonRead): boolean {
	return (
		epic_triage.is_triaged(child) &&
		issue_not_before.is_due(child.body, read.now_ms) &&
		!run_board_layout.is_blocked(child, read)
	)
}

// Every open issue holding a lane as `backlog:next` reads it (`epic-busy.ts`): `in-progress` and no
// park label — a paused lane, or one another run or a person works, holds as this run's lanes do.
function running_labelled(read: ReasonRead): Array<Labelled> {
	return [...read.plan.labels]
		.filter(([, labels]) => has_label_name(labels, IN_PROGRESS_LABEL) && !has_parked_label(labels))
		.map(([number, labels]) => ({ number, labels }))
}

// Every open parked issue: a parked `run:solo` issue still holds the gate (`epic-solo-parked.ts`).
function parked_labelled(read: ReasonRead): Array<Labelled> {
	return [...read.plan.labels]
		.filter(([, labels]) => has_parked_label(labels))
		.map(([number, labels]) => ({ number, labels }))
}

// The `in-progress` issues whose paths stay held: a plan up to a poll old may still label a child the
// statuses already read as finished, which holds nothing.
function labelled_holders(read: ReasonRead): Array<number> {
	return running_labelled(read)
		.map((item) => item.number)
		.filter((number) => {
			const state = read.statuses.get(number)?.state

			return state === undefined || !run_board_layout_order.is_finished(state)
		})
}

// The parked issues whose lane is still open: their work is unfinished, so they hold their declared
// paths as `backlog:next` reads them (`backlog-gate-scope.ts`, joshuafolkken/kit#9307).
function parked_holders(read: ReasonRead): Array<number> {
	const open = new Set(read.plan.open_lanes)

	return parked_labelled(read)
		.filter((item) => issue_run_hold.is_parked_in_flight(item.labels))
		.filter((item) => open.has(String(item.number)))
		.map((item) => item.number)
}

function pool_of(read: ReasonRead): Pool {
	const waiting = run_board_layout.waiting_children(read)
	const running = running_of(read)
	const candidates = waiting.filter((child) => is_candidate(child, read))

	// Parked first, so a path a running issue also declares names the running one, as `backlog:next`'s
	// `held_claims` does.
	const holders = [...parked_holders(read), ...running, ...labelled_holders(read)]

	return {
		running,
		overlap_holders: [...new Set(holders)],
		withheld: read.plan.withheld ?? new Set(),
		planning: run_board_planning.planning_of(read, running),
		solo: epic_solo.queue_of(candidates),
		solo_holder:
			epic_solo.holder_of(running_labelled(read)) ?? epic_solo.holder_of(parked_labelled(read)),
	}
}

function planned_of(child: EpicChild, pool: Pool): RowReason | undefined {
	return pool.planning?.issue === child.number ? pool.planning.reason : undefined
}

// Who paused a holder's lane and when (joshuafolkken/kit#4270), which its row draws after the tail:
// only a paused lane's status carries who paused it, and its end is when.
function paused_of(status: ItemStatus | undefined): RowReason['paused'] {
	const { ended_ms, paused_by } = status ?? {}

	if (paused_by === undefined || ended_ms === undefined) return undefined

	return { since_ms: ended_ms, by: paused_by }
}

// `📂 4238 … scripts/gate/machine-capacity.ts`: the running, lane-holding, stopped `in-progress` or parked-with-open-lane issue holding a path this row declares,
// and the path after the title — with when and by what the holder was paused, where it is.
function overlap_of(child: EpicChild, read: ReasonRead, pool: Pool): RowReason | undefined {
	const { declared = new Map(), context } = read.plan
	const others = pool.overlap_holders.filter((holder) => holder !== child.number)
	const holding = { holders: others, repo: context.repo }
	const clash = backlog_overlap.running_clash(child, declared, holding)

	if (clash === undefined) return undefined

	const paused = paused_of(read.statuses.get(clash.holder))
	const reason = { icon: WAIT_ICONS.path, issues: [String(clash.holder)], tail: clash.path }

	return paused === undefined ? reason : { ...reason, paused }
}

// `🧵 4/4`: how many lanes hold a place against the limit the row starts after a free one of. Every
// waiting row repeated the same breakdown of them, so the row counts them and names none (#4111).
function no_lane_of(read: ReasonRead): RowReason {
	const { occupied_count = 0, lane_limit } = read
	const seats = lane_capacity.seat_text(read.lane_capacity)

	if (seats !== undefined) return { icon: WAIT_ICONS.lane, value: seats }

	if (lane_limit === undefined) return { icon: WAIT_ICONS.lane }

	return { icon: WAIT_ICONS.lane, value: `${String(occupied_count)}/${String(lane_limit)}` }
}

// `🧠 88% … 💾 12M/s`: run:board's own latest 🧠 / 💾, not the driver's reading, so a hold the kernel's
// verdict alone raised may show both green. Each is drawn only where it was read (#4084); the 💾 follows
// the title, so the row draws 🧠 once.
function no_memory_of(gauges: MachineGauges | undefined): RowReason {
	const { percent_text, rate_text } = run_board_machine_line
	const memory = gauges?.memory_percent
	const swap = gauges?.swap_mb_per_s

	return {
		icon: WAIT_ICONS.memory,
		value: memory === undefined ? undefined : percent_text(memory).trim(),
		tail: swap === undefined ? undefined : `${HEADER_ICONS.swap} ${rate_text(swap).trim()}`,
	}
}

// `🔋 10-25 16:30`: the reset a usage limit holds every launch until, in the board's local time;
// `🔑 10-25 16:30` where the hold is an authentication failure's recheck instead.
function usage_limit_of(reset_ms: number, cause: HoldCause | undefined): RowReason {
	const icon = cause === 'auth' ? WAIT_ICONS.auth_failure : WAIT_ICONS.usage_limit

	return { icon, at_ms: reset_ms }
}

// The machine's room: no lane left under the limit, else a usage limit not yet reset, else no memory
// for one more — the order `backlog:drive` asks them in.
function room_wait(read: ReasonRead): RowReason | undefined {
	if (read.free_lanes === NO_FREE_LANES) return no_lane_of(read)

	if (read.usage_reset_ms !== undefined) {
		return usage_limit_of(read.usage_reset_ms, read.usage_cause)
	}

	return read.is_memory_held === true ? no_memory_of(read.gauges) : undefined
}

// `🔒 4374`: the running or parked `run:solo` issue nothing new starts beside until it merges, is
// closed, or has `run:solo` removed.
function held_solo_of(pool: Pool): RowReason | undefined {
	if (pool.solo_holder === undefined) return undefined

	return { icon: WAIT_ICONS.solo_running, issues: [String(pool.solo_holder)] }
}

// `🧍 4288+1 … 4268`: a `run:solo` issue starts only into an idle repository, so it names the running
// lanes it waits for — the first in the condition column, the rest after the title.
function alone_of(running: ReadonlyArray<number>): RowReason | undefined {
	return running.length === 0 ? undefined : { icon: WAIT_ICONS.solo, issues: running.map(String) }
}

// `🙅 4287`: nothing ranked behind a waiting `run:solo` issue is offered past it.
function solo_of(child: EpicChild, pool: Pool): RowReason | undefined {
	const { solo } = pool

	if (solo === undefined) return undefined
	if (solo.solo.number === child.number) return alone_of(pool.running)
	const is_behind = solo.behind.some((item) => item.number === child.number)

	return is_behind ? { icon: WAIT_ICONS.solo_ahead, issues: [String(solo.solo.number)] } : undefined
}

// The `run:solo` gate as `epic_solo.select` reads it: a running `run:solo` issue first, then a waiting
// one's wait.
function solo_wait(child: EpicChild, pool: Pool): RowReason | undefined {
	return held_solo_of(pool) ?? solo_of(child, pool)
}

// A candidate nothing blocks, in the order the driver answers, which is what
// `backlog:next` answers — a running `run:solo` issue, then a waiting `run:solo` issue's wait, then a path a running issue declares, then a pool with no lane
// left, then a usage limit not yet reset, then a machine with no memory.
function offer_wait(child: EpicChild, read: ReasonRead, pool: Pool): RowReason | undefined {
	return solo_wait(child, pool) ?? overlap_of(child, read, pool) ?? room_wait(read)
}

// `📅 3/10`: the merges the ledger recorded after the declared pull request merged, of those the body
// waits on; `📅 4313` while that pull request has not merged or its merge is unread — the cited issue
// for a condition waiting on the pull request that closes it.
function sample_wait_of(child: EpicChild): RowReason | undefined {
	const observation = issue_observation_gate.wait_of(child.body)

	if (observation !== undefined) {
		return {
			icon: WAIT_ICONS.not_before,
			value: 'evidence',
			tail: observation.reason,
			evidence_url: observation.url,
		}
	}

	const wait = issue_sample_gate.wait_of(child.body)

	if (wait === undefined) return undefined
	if (wait.kind !== 'short') return { icon: WAIT_ICONS.not_before, issues: [String(wait.cited)] }

	return { icon: WAIT_ICONS.not_before, value: `${String(wait.counted)}/${String(wait.needed)}` }
}

// `📅 9715`: the body's release gate (`issue_release_gate.declaration()`) is not met — no published release contains that pull
// request, or that is unread; the tail says which.
function release_wait_of(child: EpicChild): RowReason | undefined {
	const wait = issue_release_gate.wait_of(child.body)

	if (wait === undefined) return undefined

	return {
		icon: WAIT_ICONS.not_before,
		issues: [String(wait.cited)],
		tail: issue_release_gate.reason_of(wait),
	}
}

// `📅 10-20 16:30`: the start time the body declares and the clock has not reached, in the board's
// local time.
function not_before_of(child: EpicChild, now_ms: number): RowReason | undefined {
	const ms = issue_not_before.waiting_ms(child.body, now_ms)

	if (ms === undefined) return sample_wait_of(child) ?? release_wait_of(child)

	return {
		icon: WAIT_ICONS.not_before,
		at_ms: ms,
		not_before_ms: ms,
	}
}

// `🔗 4183`: the blockers still standing. A row the classifier withholds for a person is drawn the
// same way — the blocker a person acts on leads the 🙋 decision section with the action
// (`run-board-decision-rows.ts`, joshuafolkken/kit#8026), so the row it holds says no more.
function blocker_reason(waits: ReadonlyArray<string>): RowReason {
	return { icon: WAIT_ICONS.blocker, issues: waits }
}

// `✋`: an issue nobody has judged, due and unblocked, held alone for its judgment while `backlog:next`
// offers the triaged candidates (`epic-triage.ts`); `❓ 4183` where a blocker still stands, naming the
// first, or `❓` alone where its start time is ahead.
function untriaged_of(child: EpicChild, waits: ReadonlyArray<string>, read: ReasonRead): RowReason {
	if (is_untriaged_candidate(child, read)) return { icon: WAIT_ICONS.held }

	return { icon: WAIT_ICONS.untriaged, issues: waits.slice(0, FIRST_ONLY) }
}

function wait_of(
	child: EpicChild,
	waits: ReadonlyArray<string>,
	read: ReasonRead,
	pool: Pool,
): RowReason | undefined {
	if (!epic_triage.is_triaged(child)) return untriaged_of(child, waits, read)
	if (waits.length > 0) return blocker_reason(waits)

	return not_before_of(child, read.now_ms) ?? offer_wait(child, read, pool)
}

// `📰` with the step the pending filing still lacks (`run-board-publication.ts`), whatever else would
// keep the row (joshuafolkken/kit#7572). Any open epic's task list reaches the child, not only an
// opted-in one's, so `tracked` alone would ask a child of another epic for an epic placement.
function publication_of(child: EpicChild, { plan }: ReasonRead): RowReason | undefined {
	const epic = plan.tracked.get(child.number) ?? plan.epics?.get(child.number)

	return run_board_publication.reason_of(child, epic)
}

// `👤` with why no pickup takes the row and the command a person starts it by
// (`issue-pickup-refusal.ts`), whatever it would otherwise wait on (joshuafolkken/kit#9234).
function refusal_of(child: EpicChild, { plan }: ReasonRead): RowReason | undefined {
	const reference = epic_graph.format_reference(child, plan.context.repo)
	const tail = issue_pickup_refusal.reason_of(child.labels, reference)

	return tail === undefined ? undefined : { icon: WAIT_ICONS.manual, tail }
}

// What keeps the row from the pickup whatever the pool holds.
function withheld_of(child: EpicChild, read: ReasonRead): RowReason | undefined {
	return publication_of(child, read) ?? refusal_of(child, read)
}

// What each waiting row of one layout says, the pool-wide facts read once for all of them.
function reader(read: ReasonRead): ReasonOf {
	const current = { ...read, ...run_board_human_merge.overlay_of(read.plan, read.statuses) }
	const pool = pool_of(current)

	return function reason_of(child, waits) {
		return (
			run_board_human_merge.reason_of(child, current.plan) ??
			stage_of(child, current) ??
			planned_of(child, pool) ??
			withheld_of(child, current) ??
			wait_of(child, waits, current, pool)
		)
	}
}

const run_board_reason = { reader }

export { run_board_reason }
export type { ReasonRead }
