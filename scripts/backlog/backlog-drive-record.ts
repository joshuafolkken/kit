import { issue_cite } from '#scripts/issue/issue-cite'
import { run_carry, type RunCarry } from '#scripts/run/carry/run-carry'
import { run_stalled } from '#scripts/run/park/run-stalled'
import { run_stalled_park } from '#scripts/run/park/run-stalled-park'
import { backlog_arrival_added, type EventReader } from './backlog-arrival-added'
import type { LoopPorts } from './backlog-drive'
import type { ReadmitPorts } from './backlog-drive-adopt'
import { backlog_drive_launch } from './backlog-drive-launch'
import type { DriveLaunch } from './backlog-drive-launch-pass'
import { backlog_drive_restore } from './backlog-drive-restore'
import { backlog_yield_cap } from './backlog-yield-cap'

// The run's own record the driver reads: the carry, and the two answers the ask interval takes from the
// run (joshuafolkken/kit#6788) — an issue `run:add` handed it, and a named issue left to dispatch — and
// the yield cap's (joshuafolkken/kit#6799): the stream's yields of an issue, and the park a trip writes;
// and the `run:stalled` park a refused launch writes (joshuafolkken/kit#6878).

async function read_record(): Promise<RunCarry | undefined> {
	const target = await run_carry.repository_directory()

	if (target === undefined) return undefined

	const read = run_carry.read_carry(run_carry.carry_path(target))

	return read.kind === 'carried' ? read.carry : undefined
}

async function is_named_left(): Promise<boolean> {
	const remaining = run_carry.remaining_of(await read_record()) ?? []

	return remaining.length > 0
}

// The refusal each issue's last stall carried, so a second one alike is told a retry repeats it.
const last_refusals = new Map<string, string>()

function refusal_lines(detail: string | undefined): Array<string> {
	return detail === undefined ? [] : ['', 'The refusal:', '', '```text', detail, '```']
}

// **The same refusal twice is not retried again** (joshuafolkken/kit#9576): the second park names the
// ways out, since the launch reads the same state and fails the same way until its cause is gone.
function next_line(issue: string, detail: string | undefined): string {
	const next = run_stalled.next_step(issue)
	const is_repeated = detail !== undefined && last_refusals.get(issue) === detail

	if (!is_repeated) return `Read the lane's log, then ${next}.`

	return `The previous launch was refused the same way, so a retry alone fails again. Remove the cause first — land the setting the refusal names on main, or close the lane (\`pnpm josh lane:close ${issue}\`) so the next launch opens it afresh — then ${next}.`
}

// The refusal rides in the comment as well as on the launch's `no-child` event.
async function stall(issue: string, outcome: DriveLaunch): Promise<void> {
	const detail = backlog_drive_launch.refusal_detail(issue)
	const comment = [
		`Parked by \`backlog:drive\`: \`lane:launch\` answered \`${outcome}\` for ${issue_cite.plain_for('program', issue)}.`,
		...refusal_lines(detail),
		'',
		next_line(issue, detail),
	].join('\n')

	if (detail === undefined) last_refusals.delete(issue)
	else last_refusals.set(issue, detail)
	await run_stalled_park.apply(issue, comment, `launch ${outcome}`)
}

// With no tick read given, the stream is read as the sibling questions read it. A stream that cannot be
// read re-admits nothing: the exclusion stands as held (joshuafolkken/kit#8599).
async function readmit(
	exclude: ReadonlyArray<string>,
	read: EventReader = backlog_arrival_added.tick_reader().read,
): Promise<ReadonlyArray<string>> {
	try {
		return backlog_drive_restore.without_readmitted(exclude, await read())
	} catch {
		return exclude
	}
}

// `read` is the tick's shared stream read (`backlog_arrival_added.tick_reader`), so the stream
// questions parse the stream once between them (joshuafolkken/kit#7016).
function record_ports(
	read?: EventReader,
): Pick<LoopPorts, 'added_since' | 'raised_since' | 'named_left' | 'yields' | 'park' | 'stall'> &
	Required<ReadmitPorts> {
	return {
		added_since: async (since_ms) => await backlog_arrival_added.is_added_since(since_ms, read),
		raised_since: async (since_ms) => await backlog_arrival_added.is_raised_since(since_ms, read),
		readmit: async (exclude) => await readmit(exclude, read),
		named_left: is_named_left,
		...backlog_yield_cap.PORTS,
		stall,
	}
}

const backlog_drive_record = { read_record, record_ports }

export { backlog_drive_record }
