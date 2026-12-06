import { git_stash } from '#scripts/git/stash/git-stash'
import { stash_push_cli } from '#scripts/git/stash/stash-push-cli'
import { issue_cite } from '#scripts/issue/issue-cite'
import { josh_command, type JoshResult } from '#scripts/josh/josh-run'
import { run_park_permission } from '#scripts/run/park/run-park-permission'
import { development_engines_verdict } from '#scripts/version/development-engines-verdict'
import { backlog_drive_launch } from './backlog-drive-launch'

// A park recommending the parent's `josh latest` (joshuafolkken/kit#9441): a new advisory reddened a
// lane's pre-push audit mid-run, and a lane may not update dependencies (`latest-lane-guard.ts`). The
// driver updates a clean primary checkout and stashes the update under `backlogrun: josh latest for
// #<N>`, which only that Issue's relaunch pops. A dirty primary, a moved protected pin or a failed
// update (stashed aside as `backlogrun: failed josh latest for #<N>`) stays a person's; an audit still
// red after the update parks the lane again, which the driver's once-per-Issue rule leaves to a person. Procedure: `backlogrun-park.md` → "A park the driver decides".

// The park itself shows the update is owed, so the session's fresh stamp must not answer `skip`
// (`latest-stamp.ts` reads the window from this variable; zero falls back to its default).
const OWED_NOW = { JOSH_LATEST_MAX_AGE_HOURS: '0.0001' }
const OVERRIDES_PREFIX = 'overrides:'
const OVERRIDES_KEPT = 'overrides: keep'
const ENGINES_PREFIX = 'devEngines:'
const SUCCESS_EXIT_CODE = 0
// Matched by the child (`backlogrun-child.md`), so it stays English.
const PROVENANCE_HEADING = '## Provenance (backlog:drive)'

type LatestRunner = (
	argv: ReadonlyArray<string>,
	environment?: Record<string, string>,
) => Promise<JoshResult>

interface LatestPorts {
	run: LatestRunner
	// Nothing outside the observation ledger to stash, so the stash carries the update alone.
	is_clean: () => Promise<boolean>
	// No entry under the message yet, so the relaunch's pop finds exactly one.
	is_free: (message: string) => Promise<boolean>
	// The files the entry under the message carries, for its provenance comment.
	files: (message: string) => Promise<ReadonlyArray<string>>
}

async function run_josh(
	argv: ReadonlyArray<string>,
	environment?: Record<string, string>,
): Promise<JoshResult> {
	return await josh_command.josh_run(argv, { should_forward_stderr: true, environment })
}

async function stash_files(message: string): Promise<ReadonlyArray<string>> {
	const selection = git_stash.select(await git_stash.list(), message)

	return selection.kind === 'match' ? await git_stash.changed_paths(selection.selector) : []
}

const PORTS: LatestPorts = {
	run: run_josh,
	is_clean: async () => !(await git_stash.has_stashable_changes()),
	is_free: async (message) => git_stash.select(await git_stash.list(), message).kind === 'none',
	files: stash_files,
}

function failed_stash(issue: string): string {
	return `backlogrun: failed josh latest for ${issue_cite.plain_for('program', issue)}`
}

function verdicts(out: string, prefix: string): ReadonlyArray<string> {
	return out
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith(prefix))
}

// Both verdict lines printed and keeping their pins; a missing line is a check that did not run.
function is_kept(out: string): boolean {
	const overrides = verdicts(out, OVERRIDES_PREFIX)
	const engines = verdicts(out, ENGINES_PREFIX)

	if (overrides.length === 0 || engines.length === 0) return false

	return (
		overrides.every((line) => line === OVERRIDES_KEPT) &&
		engines.every((line) => development_engines_verdict.is_intact(line))
	)
}

async function is_stashed(message: string, run: LatestRunner): Promise<boolean> {
	const stash = await run(['stash:push', message])

	return stash.code === SUCCESS_EXIT_CODE && stash.out.startsWith(stash_push_cli.STASHED_VERDICT)
}

async function is_ready(message: string, ports: LatestPorts): Promise<boolean> {
	return (await ports.is_clean()) && (await ports.is_free(message))
}

// The update's output when it ran and kept both protected pins; `undefined` otherwise.
async function kept_output(run: LatestRunner): Promise<string | undefined> {
	const latest = await run(['latest:if-required'], OWED_NOW)

	return latest.code === SUCCESS_EXIT_CODE && is_kept(latest.out) ? latest.out : undefined
}

function bullets(lines: ReadonlyArray<string>): ReadonlyArray<string> {
	return lines.map((line) => `- \`${line}\``)
}

// Where the stash the relaunch pops came from (joshuafolkken/kit#9443): the command, the files it
// changed and the pin verdicts, so the child commits them as the parent's (`backlogrun-child.md` →
// "A stash the parent handed over"). The verdicts are only read here, never acted on.
function provenance(message: string, files: ReadonlyArray<string>, out: string): string {
	const pins = [...verdicts(out, OVERRIDES_PREFIX), ...verdicts(out, ENGINES_PREFIX)]

	return [
		PROVENANCE_HEADING,
		'',
		`- stash: \`${message}\``,
		`- command: \`${run_park_permission.LATEST_COMMAND}\``,
		'- files:',
		...bullets(files).map((line) => `  ${line}`),
		'- verdicts:',
		...bullets(pins).map((line) => `  ${line}`),
	].join('\n')
}

async function record_provenance(issue: string, out: string, ports: LatestPorts): Promise<void> {
	const message = backlog_drive_launch.issue_latest_stash(issue)
	const body = provenance(message, await ports.files(message), out)

	await ports.run(['issue:comment', issue, '--body', body])
}

// The update run and stashed under the Issue's own name for its relaunch; `false` leaves the park for
// a person. A dirty primary checkout is never updated, since the stash would carry a person's work
// into the lane; a failed or pin-moving update is stashed aside under its own name, so the primary
// stays clean for the next `main:sync` and the person finds it there.
async function run_update(issue: string, ports: LatestPorts): Promise<boolean> {
	const message = backlog_drive_launch.issue_latest_stash(issue)

	if (!(await is_ready(message, ports))) return false
	const out = await kept_output(ports.run)

	if (out === undefined) await is_stashed(failed_stash(issue), ports.run)
	if (out === undefined || !(await is_stashed(message, ports.run))) return false
	await record_provenance(issue, out, ports)

	return true
}

// One update at a time (joshuafolkken/kit#9447): the primary checkout carries one stash, so a request
// for another Issue queues behind the running one, and a repeated request for the same Issue shares
// its run. The caller need not await it — the driver keeps collecting and launching meanwhile.
const in_flight = new Map<string, Promise<boolean>>()
const queue = { tail: Promise.resolve() }

async function ended(run: Promise<unknown>): Promise<void> {
	try {
		await run
	} catch {
		// The run's own caller sees the error; the queue only needs to know it ended.
	}
}

async function queued(
	issue: string,
	ports: LatestPorts,
	previous: Promise<void>,
): Promise<boolean> {
	await previous

	try {
		return await run_update(issue, ports)
	} finally {
		in_flight.delete(issue)
	}
}

async function update(issue: string, ports: LatestPorts = PORTS): Promise<boolean> {
	const running = in_flight.get(issue)

	if (running !== undefined) return await running
	const next = queued(issue, ports, queue.tail)

	queue.tail = ended(next)
	in_flight.set(issue, next)

	return await next
}

const backlog_drive_latest = { PROVENANCE_HEADING, failed_stash, update }

export type { LatestPorts, LatestRunner }
export { backlog_drive_latest }
