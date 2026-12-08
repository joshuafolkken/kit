import { git_stash } from '#scripts/git/stash/git-stash'
import { issue_cite } from '#scripts/issue/issue-cite'
import { lane_launch_cli, type LaunchOutcome } from '#scripts/lane/lane-launch-cli'
import { run_event_setup } from '#scripts/run/event/run-event-setup'
import { run_startup } from '#scripts/run/startup/run-startup'
import { backlog_drive_holder } from './backlog-drive-holder'
import { backlog_drive_launch_pass, type DriveLaunch } from './backlog-drive-launch-pass'
import { backlog_drive_owner } from './backlog-drive-owner'
import { backlog_drive_split_unit } from './backlog-drive-split-unit'
import { backlog_drive_trace } from './backlog-drive-trace'
import { backlog_measure_close } from './backlog-measure-close'

const { HELD_LAUNCH, MEASURED_LAUNCH, SPLIT_LAUNCH, UNSAMPLED_LAUNCH } = backlog_drive_launch_pass

// The driver's lane launch. The parent that ran `josh latest` in the primary
// checkout leaves its rewritten lock file in a stash under this message — `backlogrun-lanes.md` →
// "Once per repository, before the first lane opens" — and the lane that pops it carries the update
// into its pull request. **The stash itself is the "first lane" marker**: each launch asks whether it
// is still on the stack, and the pop that `lane:launch --stash` runs consumes it, so the first launch
// after the push takes it and every later one finds nothing. A restarted driver needs no memory of
// which lane was first. Two entries under the message are a state a person resolves, so neither is
// guessed at — the launch goes ahead without one, as `stash:pop` would refuse it anyway. That skip is
// said on stderr, because `stash:pop` refusing would have been heard and a silent skip would let the
// update never reach a pull request.
const LATEST_STASH_MESSAGE = 'backlogrun: josh latest before lanes'

async function latest_stash(): Promise<string | undefined> {
	const selection = git_stash.select(await git_stash.list(), LATEST_STASH_MESSAGE)

	if (selection.kind === 'ambiguous') {
		console.error(
			`Launching without the "${LATEST_STASH_MESSAGE}" stash: ${selection.selectors.join(', ')} all match — keep one.`,
		)
	}

	return selection.kind === 'match' ? LATEST_STASH_MESSAGE : undefined
}

// The update the driver ran for one parked lane's `josh latest` park (joshuafolkken/kit#9441) is
// stashed under that Issue's own name, so only its relaunch pops it — never the pass's first launch.
function issue_latest_stash(issue: string): string {
	return `backlogrun: josh latest for ${issue_cite.plain_for('program', issue)}`
}

async function own_stash(issue: string): Promise<string | undefined> {
	const message = issue_latest_stash(issue)
	const selection = git_stash.select(await git_stash.list(), message)

	return selection.kind === 'match' ? message : undefined
}

// **One launch at a time holds the stash** (joshuafolkken/kit#5519): a pass's launches run side by
// side, and each asking the stack alone would find the stash every one of them, before any pop. The
// claim is taken before the stack is read and given back when the launch ends, so a pop that refused
// leaves the stash for the next pass's first launch.
const stash_holders = new Set<string>()

async function launch_ready(issue: string): Promise<LaunchOutcome> {
	const { launch_ready_lane } = lane_launch_cli
	const own = await own_stash(issue)

	if (own !== undefined) return await launch_ready_lane({ issue, stash: own })
	if (stash_holders.size > 0) return await launch_ready_lane({ issue, stash: undefined })

	stash_holders.add(issue)

	try {
		return await launch_ready_lane({ issue, stash: await latest_stash() })
	} finally {
		stash_holders.delete(issue)
	}
}

// A refusal's stage keeps the failing step's own explanation after the issue, folded onto the event's
// one line and capped, since the board draws the newest stage whole as its header; the
// `no child launched` prefix the board ends the stage on is unchanged.
const DETAIL_LIMIT = 200

function no_child(issue: string, detail: string | undefined): string {
	const event = run_event_setup.no_child(issue)

	if (detail === undefined) return event

	const folded = detail.replaceAll(/\s+/gu, ' ')
	const capped = folded.length > DETAIL_LIMIT ? `${folded.slice(0, DETAIL_LIMIT)}…` : folded

	return `${event}: ${capped}`
}

// An issue its measurement declaration closed, or that waits for a sample, takes no lane
// (`backlog-measure-close.ts`, which puts the wait on the stream).
async function measured(issue: string): Promise<DriveLaunch | undefined> {
	const outcome = await backlog_measure_close.outcome(issue)

	if (outcome === 'closed') return MEASURED_LAUNCH

	return outcome === 'wait' ? UNSAMPLED_LAUNCH : undefined
}

// The refusal's own explanation, kept per issue until its next launch, so the park the driver writes
// for it names why (joshuafolkken/kit#9576) rather than pointing at a log that may not hold it.
const refusals = new Map<string, string>()

function refusal_detail(issue: string): string | undefined {
	return refusals.get(issue)
}

function keep_refusal(issue: string, detail: string | undefined): void {
	if (detail === undefined) refusals.delete(issue)
	else refusals.set(issue, detail)
}

async function launch_and_report(issue: string): Promise<DriveLaunch> {
	await run_event_setup.emit(run_event_setup.opening_lane(issue))

	const outcome = await launch_ready(issue)
	const is_refused = outcome.kind !== 'launched' && outcome.kind !== 'waiting'

	keep_refusal(issue, is_refused ? outcome.detail : undefined)
	// A refusal the driver waits out writes nothing else, so the lane's stage is ended here.
	if (is_refused) await run_event_setup.emit(no_child(issue, outcome.detail))

	return outcome.kind
}

// An issue another run holds takes no second worker (`backlog-drive-holder.ts`); its stage ends on the
// reason. Asked last, after the minutes the split-only unit may take, so a claim made meanwhile counts.
async function is_held_elsewhere(issue: string): Promise<boolean> {
	const reason = await backlog_drive_holder.holder(issue)

	if (reason === undefined) return false

	await run_event_setup.emit(no_child(issue, `another run holds it — ${reason}`))

	return true
}

// Ownership is rechecked after the split-only unit, before any lane opens.
async function opened(issue: string, owner: string): Promise<DriveLaunch> {
	await backlog_drive_owner.assert_current(owner)
	const settled = await run_startup.phase('measurement', async () => await measured(issue), {
		edge_of: (value) => (value === UNSAMPLED_LAUNCH ? 'waiting' : 'done'),
	})
	if (settled !== undefined) return settled
	const split = await run_startup.phase(
		'split assessment',
		async () => await backlog_drive_split_unit.run(issue),
	)
	if (split === 'split') return SPLIT_LAUNCH
	await backlog_drive_owner.assert_current(owner)
	if (await is_held_elsewhere(issue)) return HELD_LAUNCH

	return await launch_and_report(issue)
}

function launch_edge(value: DriveLaunch): 'done' | 'failed' {
	return value === 'unopened' || value === 'failed' ? 'failed' : 'done'
}

// The launch opened and closed on the stream (`backlog-drive-trace.ts`).
async function launch(issue: string, owner: string): Promise<DriveLaunch> {
	return await run_startup.phase(
		'launch',
		async () =>
			await backlog_drive_trace.traced(
				issue,
				backlog_drive_trace.STEP.LAUNCH,
				async () => await opened(issue, owner),
			),
		{
			issue,
			root: true,
			edge_of: (value) =>
				value === 'waiting' || value === 'unsampled' ? 'waiting' : launch_edge(value),
		},
	)
}

const backlog_drive_launch = { LATEST_STASH_MESSAGE, issue_latest_stash, launch, refusal_detail }

export { backlog_drive_launch }
