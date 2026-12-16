import type { OpenIssueData } from '#scripts/git/git-schemas'
import { issue_cite } from '#scripts/issue/issue-cite'
import { has_any_label, NEEDS_DECISION_LABEL } from '#scripts/issue/issue-labels'
import { josh_command } from '#scripts/josh/josh-run'
import { telegram_notify } from '#scripts/notify/telegram-notify'
import type { DriveState } from './backlog-drive'
import { backlog_drive_after_merge } from './backlog-drive-after-merge'
import { backlog_drive_idle } from './backlog-drive-idle'
import { backlog_drive_idle_words } from './backlog-drive-idle-words'
import { backlog_drive_notified_store } from './backlog-drive-notified-store'

// The parks `backlog:drive` sweeps on every watch pass (joshuafolkken/kit#9485). It decides each park
// whose own recommendation needs no person (`backlog_drive_after_merge.resolve`'s `recommended` scope),
// also while other lanes run — a busy run is never idle, so an idle-only decision left such a park
// waiting on a person (joshuafolkken/kit#9551); a `josh latest` alone waits for an idle pass. A park
// with no recommendation, a tier C one or one a
// person must take stays. The parks still waiting are then announced in one message, each once while it
// stays parked. Best-effort: the loop is only reporting, so a failed read, decision or send is dropped.

const PARKED = new Set([NEEDS_DECISION_LABEL])
const RECOVERY =
	'Answer each park with a decision comment on its issue (`backlogrun-park.md`); rerun a failed `run:add <N> --retry` by hand.'
const SUCCESS_EXIT_CODE = 0

interface SweepPorts {
	read_issues: () => Promise<ReadonlyArray<OpenIssueData> | undefined>
	resolve: (issue: string) => Promise<boolean>
	// Whether a background `josh latest` already decides the issue (`backlog_drive_after_merge.is_busy`).
	is_busy: (issue: string) => boolean
	// Whether the issue's park recommends `josh latest` (`backlog_drive_after_merge.is_latest_parked`).
	is_latest: (issue: string) => Promise<boolean>
	send: (body: string) => Promise<boolean>
	// Requeues a decided park's child (`run:add --retry`, as `backlog:triage --adopt` does): a named run
	// already booked the parked issue done. `false` when it failed: the park is cleared, so a person reruns it.
	requeue: (issue: string) => Promise<boolean>
	// The parks already announced; an issue leaves once it is no longer parked.
	notified: Set<string>
	// Writes `notified` where a restarted `backlog:drive` reads it back (joshuafolkken/kit#9643).
	save_notified: () => void
	// The parks already offered to `resolve`: a parent act that failed (a `josh latest`, a blocked-by
	// write) stays a person's and is not retried while the issue stays parked.
	tried: Set<string>
}

function key_of(issue: OpenIssueData): string {
	return String(issue.number)
}

// `undefined` when the read failed.
async function parked_issues(ports: SweepPorts): Promise<Array<OpenIssueData> | undefined> {
	const issues = await ports.read_issues()

	return issues?.filter((issue) => has_any_label(issue.labels, PARKED))
}

// Drops from `seen` every issue no longer in `present`; whether any was dropped.
function forget_gone(seen: Set<string>, present: ReadonlyArray<OpenIssueData>): boolean {
	const keys = new Set(present.map((issue) => key_of(issue)))
	const gone = [...seen].filter((key) => !keys.has(key))

	for (const key of gone) seen.delete(key)

	return gone.length > 0
}

// The tail follows the session language; the citation and title stay as they are.
function requeue_failed(issue: OpenIssueData): string {
	const tail = backlog_drive_idle_words.session_words().requeue_failed(key_of(issue))

	return `- ${issue_cite.plain_for('telegram', issue.number)} ${issue.title} — ${tail}`
}

// `josh latest` updates the primary checkout for minutes, so its park waits for a pass with no lane in
// flight rather than stall this one; it is not yet tried.
async function is_held(key: string, is_idle: boolean, ports: SweepPorts): Promise<boolean> {
	return !is_idle && (await ports.is_latest(key))
}

async function is_decided(
	issue: OpenIssueData,
	is_idle: boolean,
	ports: SweepPorts,
): Promise<boolean> {
	const key = key_of(issue)

	if (ports.tried.has(key) || (await is_held(key, is_idle, ports))) return false
	ports.tried.add(key)
	if (!(await ports.resolve(key))) return false
	if (!(await ports.requeue(key))) await ports.send(requeue_failed(issue))

	return true
}

// One at a time: each decision runs `issue:comment` and `run:park --clear` on the shared checkout.
async function undecided(
	parked: ReadonlyArray<OpenIssueData>,
	is_idle: boolean,
	ports: SweepPorts,
): Promise<Array<OpenIssueData>> {
	const left: Array<OpenIssueData> = []

	for (const issue of parked) {
		// eslint-disable-next-line no-await-in-loop -- decisions share one checkout, so they run in turn
		if (!(await is_decided(issue, is_idle, ports))) left.push(issue)
	}

	return left
}

function unannounced(
	waiting: ReadonlyArray<OpenIssueData>,
	notified: Set<string>,
): Array<OpenIssueData> {
	return waiting.filter((issue) => !notified.has(key_of(issue)))
}

function describe(issues: ReadonlyArray<OpenIssueData>): string {
	return issues
		.map((issue) => `- ${issue_cite.plain_for('telegram', issue.number)} ${issue.title}`)
		.join('\n')
}

async function announce(waiting: ReadonlyArray<OpenIssueData>, ports: SweepPorts): Promise<void> {
	const fresh = unannounced(waiting, ports.notified)

	if (fresh.length === 0 || !(await ports.send(describe(fresh)))) return
	for (const issue of fresh) ports.notified.add(key_of(issue))
	ports.save_notified()
}

async function sweep_with(state: DriveState, ports: SweepPorts): Promise<void> {
	const labelled = await parked_issues(ports)

	// A failed read says nothing about the labels, so it forgets nothing.
	if (labelled === undefined) return
	forget_gone(ports.tried, labelled)
	// Only a lifted label forgets an announcement: a busy issue that returns is not announced again.
	if (forget_gone(ports.notified, labelled)) ports.save_notified()
	const parked = labelled.filter((issue) => !ports.is_busy(key_of(issue)))

	await announce(await undecided(parked, state.in_flight.length === 0, ports), ports)
}

async function send_parked(body: string): Promise<boolean> {
	return await telegram_notify.headline('parked', { body, recovery: RECOVERY })
}

async function requeue(issue: string): Promise<boolean> {
	const result = await josh_command.josh_run(['run:add', issue, '--retry'], {
		should_forward_stderr: true,
	})

	return result.code === SUCCESS_EXIT_CODE
}

// One small file read at import: lazy loading would need a mutable top-level cache.
const NOTIFIED = backlog_drive_notified_store.load()

const DEFAULT_PORTS: SweepPorts = {
	read_issues: backlog_drive_idle.read_pool,
	resolve: async (issue) =>
		await backlog_drive_after_merge.resolve(issue, undefined, 'recommended'),
	is_busy: backlog_drive_after_merge.is_busy,
	is_latest: async (issue) => await backlog_drive_after_merge.is_latest_parked(issue),
	send: send_parked,
	requeue,
	notified: NOTIFIED,
	save_notified: () => {
		backlog_drive_notified_store.save(NOTIFIED)
	},
	tried: new Set(),
}

// The production `parks` port.
async function sweep(state: DriveState, ports: SweepPorts = DEFAULT_PORTS): Promise<void> {
	try {
		await sweep_with(state, ports)
	} catch {
		// Reporting is best-effort: a sweep we could not read, decide or send is dropped.
	}
}

const backlog_drive_park_sweep = { describe, sweep }

export type { SweepPorts }
export { backlog_drive_park_sweep }
