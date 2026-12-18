import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pr_classification } from '#scripts/ci/pr-classification'
import { git_gh_exec } from '#scripts/gh/git-gh-exec'
import { git_gh_issue_write } from '#scripts/gh/git-gh-issue-write'
import { issue_cite } from '#scripts/issue/issue-cite'
import { OTHER_CHANGE_LABEL } from '#scripts/issue/issue-labels'
import { GATE_COMMAND } from '#scripts/josh/josh-command-types'
import { error_text } from '#scripts/lib/error-message'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { live_evidence } from '#scripts/review/live-evidence'
import { build_upgrade_command } from '#scripts/version/upgrade-shell-command'
import { create_version_command_config } from '#scripts/version/version-command-config'
import { execaSync } from 'execa'
import { propagate_git } from './propagate-git'
import { propagate_git_failure } from './propagate-git-failure'
import { propagate_run, type RunStep, type StepResult } from './propagate-run'
import { propagate_targets, type PropagateTarget } from './propagate-targets'

// Executing one consumer's steps for real.
//
// Kept out of the command module because two of the steps are not plain spawns: the pre-check is a
// decision made from git probes, and the pull-request step needs the issue number the step before it
// created. A closure carries that number instead of module-level state, so a run is self-contained
// and the sequencing stays testable.

const SUCCESS_EXIT_CODE = 0
// The consumer-side gate. `josh gate` is the same command the AI documents require of a person
// — running the four checks concurrently and reporting every failure in one
// pass — so the chain is not repeated here. It resolves in the consumer's directory, which by this
// point has already been upgraded to the version being propagated, so the command is present.
const VERIFY_SCRIPT = `pnpm josh ${GATE_COMMAND}`
// `josh latest` behind an install of its own. The sync can add devDependencies to `package.json`
// without installing them, and `josh latest` does not always re-resolve the lockfile: when the age
// gate would downgrade a dependency it restores the files it found and exits zero. Installing first
// makes the tree it finds a consistent one, so the lockfile matches `package.json` on either path.
// `--no-frozen-lockfile` because the install exists to write the lockfile, which pnpm refuses under CI.
const LATEST_SCRIPT = 'pnpm install --no-frozen-lockfile && pnpm josh latest'

// The commands the release-independent spawning steps run inside the target's own directory. The
// upgrade and the sync are not here: both are per toolkit, so they are built from the plan instead.
const LINT_RELATED_COMMAND: ReadonlyArray<string> = ['pnpm', 'josh', 'lint:related']
const TEST_RELATED_COMMAND: ReadonlyArray<string> = ['pnpm', 'josh', 'test:related']
const STEP_COMMANDS: Readonly<Record<string, ReadonlyArray<string>>> = {
	[propagate_run.STEP_LATEST]: ['sh', '-c', LATEST_SCRIPT],
	[propagate_run.STEP_LINT_RELATED]: LINT_RELATED_COMMAND,
	[propagate_run.STEP_TEST_RELATED]: TEST_RELATED_COMMAND,
	[propagate_run.STEP_VERIFY]: ['sh', '-c', VERIFY_SCRIPT],
}

// kit's own CLI name. The sync is spelled through the *toolkit's* bin rather than hardcoded, because
// `@joshuafolkken/app-kit` syncs with `josh-app` and `@joshuafolkken/game-kit` with `josh-game`; a
// run that synced only `josh` would leave the other toolkit's managed files behind.
const JOSH_BIN = 'josh'

// `pnpm <bin>` resolves the target's own installed CLI, never this checkout — which is what keeps
// the sync a consumer-side sync and leaves kit's self-sync guard satisfied.
function sync_command(bin_name: string): ReadonlyArray<string> {
	return ['pnpm', bin_name, 'sync']
}

// The upgrade installs the version the plan names. For `josh propagate` that is the **exact**
// version that was waited for, not the registry's latest — `josh version:upgrade` resolves latest,
// which would defeat the exact-version wait: a release published while the run was in flight would
// be the one every consumer received. `josh adopt` names `latest` deliberately, because it is pulling
// whatever is newest inward rather than carrying one known release outward. Built through kit's own
// upgrade-command builder either way, so the lockfile repair it chains stays single-sourced — and
// its steps are argument vectors, so the version never passes through a shell. A consumer that also
// declares the toolkit under `peerDependencies` (an add-on) has that floor raised in the same install.
function upgrade_command(
	package_name: string,
	version: string,
	root: string = process.cwd(),
): ReadonlyArray<ReadonlyArray<string>> {
	const config = create_version_command_config({ package_name })
	const is_peer = propagate_targets.has_peer(root, package_name)

	return build_upgrade_command(version, true, config, { root, is_peer }).steps
}

const PROPAGATE_ORIGIN =
	'Opened by `josh propagate` from the supplier repository after the release was published.'
const RUN_NOTE =
	'The upgrade, the managed-file sync and the verification gate have already run here.'
// `josh git` refuses to open a pull request for an issue that declares no release classification,
// so the upgrade issue declares one. A dependency upgrade changes no code of
// the consumer's own, which is what `other-change` covers.
const UPGRADE_CLASSIFICATION = OTHER_CHANGE_LABEL
const EMPTY_PLAN_TITLE = 'Upgrade the installed toolkits'
const LAST_SEPARATOR = ' and '
const NAME_SEPARATOR = ', '

function issue_title(package_name: string, version: string): string {
	return `Upgrade ${package_name} to ${version}`
}

// The packages a plan names, as English prose: one name alone, two joined by "and", more as a list
// with "and" before the last. `josh git` derives the branch name from this title, so it stays one
// plain line whatever the count.
function release_names(releases: ReadonlyArray<Release>): string {
	const names = releases.map((release) => release.package_name)
	const last = names.at(-1) ?? ''
	if (names.length <= 1) return last

	return `${names.slice(0, -1).join(NAME_SEPARATOR)}${LAST_SEPARATOR}${last}`
}

// Each release with its own version, for a plan whose releases disagree on one — a toolkit's
// propagation carries the base packages at the versions that toolkit was verified with,
// so one shared "to <version>" would name a version most of them are not.
function versioned_names(releases: ReadonlyArray<Release>): string {
	const named = releases.map((release) => ({
		...release,
		package_name: `${release.package_name} to ${release.version}`,
	}))

	return `Upgrade ${release_names(named)}`
}

// One release reproduces `issue_title` exactly, which is what keeps a `propagate` run's issue title
// unchanged by the generalization.
function plan_title(releases: ReadonlyArray<Release>): string {
	const [first] = releases
	if (first === undefined) return EMPTY_PLAN_TITLE
	const is_one_version = releases.every((release) => release.version === first.version)

	return is_one_version
		? issue_title(release_names(releases), first.version)
		: versioned_names(releases)
}

function plan_body(plan: ReleasePlan): string {
	const specs = plan.releases
		.map((release) => `\`${release.package_name}@${release.version}\``)
		.join(NAME_SEPARATOR)

	return [
		`Carry ${specs} into this repository.`,
		'',
		plan.origin,
		RUN_NOTE,
		'',
		pr_classification.declaration(UPGRADE_CLASSIFICATION),
	].join('\n')
}

function issue_body(package_name: string, version: string): string {
	return plan_body({
		releases: [{ package_name, version, bin_name: JOSH_BIN }],
		origin: PROPAGATE_ORIGIN,
	})
}

// A step's result together with what the step printed, one entry per stream.
interface SpawnOutcome {
	result: StepResult
	streams: ReadonlyArray<string>
}

const NO_COMMAND = 'no command defined'

// One captured stream, as a string whatever happened. **This is not defensive padding, and the type
// it accepts is wider than execa's on purpose**: a command that fails to *spawn* at all — a consumer
// whose `pnpm` is not on the path, or a checkout directory that is gone — reports no streams, and
// both fields come back `undefined` against a declared type of `string`. Passed on as they are, the
// tail would throw on its first `replaceAll`, and nothing between here and the report catches it:
// the throw escapes the whole run, so every consumer after this one goes unattempted and the
// end-of-run block is never printed — "one consumer's failure never stops another", lost to a crash.
function captured(text: string | undefined = ''): string {
	return text
}

type StdioOption = 'inherit' | readonly ['ignore', 'inherit', 'inherit']

// What execa reports about a finished step. A process that never spawned — an executable that is
// not there — has no exit code and did not time out either; its own first line (`ENOENT` and the
// command) is the cause, where `exit timed out` would send the reader after a hang that never was.
interface StepSpawn {
	exitCode?: number | undefined
	timedOut?: boolean
	shortMessage?: string | undefined
}

function failure_detail(spawned: StepSpawn): string {
	if (spawned.exitCode !== undefined) return `exit ${String(spawned.exitCode)}`
	if (spawned.timedOut === true) return 'exit timed out'

	return (spawned.shortMessage ?? 'spawn failed').split('\n', 1)[0] ?? ''
}

function step_result(step: string, spawned: StepSpawn): StepResult {
	if (spawned.exitCode === SUCCESS_EXIT_CODE) return { step, is_ok: true }

	return { step, is_ok: false, detail: failure_detail(spawned) }
}

// Run a command in the consumer's directory with its output inherited, so a failing step shows why
// it failed rather than only `exit 1`, and so the long steps print as they run.
// The upgrade and sync commands never need an answer from a person; closing their stdin turns a
// prompt that would wait out the whole timeout into an immediate, named failure.
const NO_STDIN: StdioOption = ['ignore', 'inherit', 'inherit']

function spawn_step(
	target: PropagateTarget,
	step: string,
	command: ReadonlyArray<string>,
	stdio: StdioOption = 'inherit',
): StepResult {
	const [executable, ...rest] = command
	if (executable === undefined) return { step, is_ok: false, detail: NO_COMMAND }
	const spawned = execaSync(executable, rest, {
		cwd: target.path,
		reject: false,
		stdio,
		timeout: SUITE_TIMEOUT_MS,
	})

	return step_result(step, spawned)
}

// The same, keeping what the command printed. Only the pull-request step uses it: a consumer's
// pre-push hook names the check that stopped it in its own last lines, and without them
// the report has one exit code to attribute three sub-steps with, and can blame the wrong one.
//
// **This step's output is replayed when it finishes rather than printed as it runs**, and that is
// the price of keeping it. A synchronous spawn gives one target per file descriptor, so `['inherit',
// 'pipe']` cannot do both: execa buffers and writes the buffer out when the child exits. Nothing is
// lost, and the cost is confined to this one step — every other step above still streams, including
// the consumer's own verification gate, which is the long one. The alternative was to reproduce the
// message afterwards by pushing again with hooks enabled, which runs the consumer's whole gate a
// second time.
function spawn_captured(
	target: PropagateTarget,
	step: string,
	command: ReadonlyArray<string>,
): SpawnOutcome {
	const [executable, ...rest] = command

	if (executable === undefined) {
		return { result: { step, is_ok: false, detail: NO_COMMAND }, streams: [] }
	}

	const spawned = execaSync(executable, rest, {
		cwd: target.path,
		reject: false,
		stdin: 'inherit',
		stdout: ['inherit', 'pipe'],
		stderr: ['inherit', 'pipe'],
		timeout: SUITE_TIMEOUT_MS,
	})

	return {
		result: step_result(step, spawned),
		streams: [captured(spawned.stdout), captured(spawned.stderr)],
	}
}

// Refuse a consumer whose working tree is not clean, is not on its default branch, or is behind its
// remote. Everything after this step commits and pushes, and `josh git` stages the whole tree — so a
// consumer's unrelated work in progress would otherwise ride into the pull request.
function precheck_step(target: PropagateTarget, step: string): StepResult {
	const state = propagate_git.tree_state(target.path)
	if (state.is_ready) return { step, is_ok: true }

	return { step, is_ok: false, detail: state.reason ?? 'not ready' }
}

// Open the issue the pull request will close. `josh git` requires an issue argument — it derives the
// branch name and the `closes #N` line from it — so the upgrade gets a tracked issue in the consumer
// rather than a branchless pull request that cannot be opened at all.
//
// It posts to REST instead of running `gh issue create`: that command goes through GraphQL, which a
// cloud session is answered 403 for, while the REST endpoint is served normally.
// This was the last `gh <noun> <verb>` spawn in kit's own code, and it was
// missed by that epic's survey because the survey counted `exec_gh_command` call sites and this one
// spawned gh directly.
//
// The request is the one every issue creation builds, and the spawn is the synchronous twin of the
// one the asynchronous writers use — so no second write layer exists to disagree with the first.
// Two things follow from the switch: the multi-line body travels over stdin rather than as an
// argument, and the path names the consumer repository outright, so the call no longer depends on
// the directory it is spawned in.
// gh's own output is the only thing that distinguishes a missing scope from disabled issues from a
// repository that does not exist. Reporting `could not open an issue` alone hides all three, so the
// whole message is kept — `to_gh_error` puts the stderr summary and the JSON body REST writes to
// stdout on separate lines, and both carry the reason.
//
// **It is folded back onto one line here.** The run's report is one line per consumer, and
// `failure_reason` appends the "changes left uncommitted" warning to the end of this text — so a
// multi-line detail would print raw JSON as an unindented second line and glue that warning to the
// end of it, where nobody reading the report would see it.
function to_issue_detail(error: unknown): string {
	const message = error_text.message_of(error)

	return message.replaceAll('\n', ' ').trim()
}

function create_issue(target: PropagateTarget, title: string, body: string): IssueOutcome {
	try {
		const url = git_gh_exec.exec_gh_api_sync(
			git_gh_issue_write.issue_create_request({ title, body, repo: target.repo }),
		)

		return { url }
	} catch (error) {
		return { detail: to_issue_detail(error) }
	}
}

function open_issue(target: PropagateTarget, package_name: string, version: string): IssueOutcome {
	return create_issue(target, issue_title(package_name, version), issue_body(package_name, version))
}

// What the creation produced: the new issue's URL, or gh's reason for refusing.
interface IssueOutcome {
	url?: string
	detail?: string
}

const ISSUE_NUMBER_PATTERN = /\/(?<number>\d+)\s*$/u

// The creation returns the issue's browser URL; its last path segment supplies the number `josh git` needs.
function parse_issue_number(issue_url: string): string | undefined {
	const { groups } = ISSUE_NUMBER_PATTERN.exec(issue_url.trim()) ?? {}
	const { number: issue_number } = groups ?? {}

	return issue_number
}

// The issue step: open it, and remember its number for the pull-request step.
function issue_step(
	target: PropagateTarget,
	step: string,
	plan: ReleasePlan,
	issue_numbers: Map<string, string>,
): StepResult {
	// Nothing changed, so there is nothing to open an issue about. Reached when the upgrade installed
	// a version the consumer already had and the sync rewrote no file; opening an issue and then
	// failing on an empty commit is the alternative.
	if (propagate_git.is_clean(target.path)) {
		return { step, is_ok: true, is_complete: true, detail: 'already current — nothing to commit' }
	}

	const outcome = create_issue(target, plan_title(plan.releases), plan_body(plan))
	const number = parse_issue_number(outcome.url ?? '')

	if (number === undefined) {
		return { step, is_ok: false, detail: outcome.detail ?? 'could not open an issue' }
	}

	issue_numbers.set(target.repo, number)

	return { step, is_ok: true }
}

// Put the consumer back on its default branch. `josh git` leaves it on the feature branch, and the
// next run's pre-check would refuse it for that — the consumer would silently stop receiving
// releases. A failure names the branch as its own leftover, so a clean tree is not reported as
// "nothing was left behind" while the checkout still sits on that branch.
const RETURN_LEFTOVER = 'left behind: the checkout on the pull request branch'

function return_step(target: PropagateTarget, step: string): StepResult {
	if (propagate_git.return_to_default_branch(target.path)) return { step, is_ok: true }

	return {
		step,
		is_ok: false,
		detail: 'left on the pull request branch',
		leftover: RETURN_LEFTOVER,
	}
}

// The checks whose passing the pull request's live-evidence section records, so `josh followup` merges a
// pull request that touches `package.json` without a hand-written body. `run_target` stops at the
// first failing step, so the pull-request step is reached only after every one of them exited zero —
// what the evidence states. Capturing their output instead would stop the long gate streaming.
// Each as a person types it: the gate as its script, the related checks as their argv joined.
const EVIDENCE_COMMANDS: ReadonlyArray<string> = [
	LINT_RELATED_COMMAND.join(' '),
	TEST_RELATED_COMMAND.join(' '),
	VERIFY_SCRIPT,
]
const PASSED = 'exit 0'
const FENCE = '```'
const BODY_DIRECTORY_PREFIX = 'josh-propagate-body-'
const BODY_FILE_NAME = 'body.md'

// The pull request's body after the `closes #N` line `josh git` writes itself.
function evidence_body(): string {
	const cited = EVIDENCE_COMMANDS.map((command) => `\`${command}\``).join(NAME_SEPARATOR)

	return [
		live_evidence.EVIDENCE_HEADING,
		'',
		`Ran in this repository before the pull request was opened; a failing one stops the run before it: ${cited}.`,
		'',
		`${FENCE}text`,
		...EVIDENCE_COMMANDS.map((command) => `${command} — ${PASSED}`),
		FENCE,
	].join('\n')
}

function pull_request_command(argument: string, body_file: string): ReadonlyArray<string> {
	return ['pnpm', 'josh', 'git', '-y', '--body-file', body_file, argument]
}

// The body file sits outside the consumer's tree: `josh git` refuses one inside a work tree that git
// does not ignore, and a consumer's ignore list is not this command's to rely on.
function with_body_file<T>(body: string, use: (body_file: string) => T): T {
	const directory = mkdtempSync(path.join(tmpdir(), BODY_DIRECTORY_PREFIX))
	const body_file = path.join(directory, BODY_FILE_NAME)

	writeFileSync(body_file, body)

	try {
		return use(body_file)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

// The pull-request step, named after the issue the step before it opened.
function pull_request_step(
	target: PropagateTarget,
	step: string,
	plan: ReleasePlan,
	issue_numbers: ReadonlyMap<string, string>,
): StepResult {
	const number = issue_numbers.get(target.repo)
	if (number === undefined) return { step, is_ok: false, detail: 'no issue number' }
	const argument = `${plan_title(plan.releases)} ${issue_cite.plain_for('github', number)}`
	const outcome = with_body_file(evidence_body(), (body_file) =>
		spawn_captured(target, step, pull_request_command(argument, body_file)),
	)
	if (outcome.result.is_ok) return outcome.result

	return propagate_git_failure.attribute(target.path, outcome.result, outcome.streams)
}

// One toolkit release being carried, as one value so the step handlers stay within the parameter
// limit. `bin_name` is the CLI that toolkit installs, which is what its own `sync` is spelled with.
interface Release {
	package_name: string
	version: string
	bin_name: string
}

// What one run carries: the releases, and the sentence naming the command that opened the issue.
// `josh propagate` always passes exactly one release; `josh adopt` passes every toolkit installed in
// the repository it runs in. Only the upgrade and the sync repeat per
// release — the pre-check, the verification gate, the issue, the pull request and the return to the
// default branch happen once, which is why the step order does not depend on the plan — `josh adopt`
// runs `propagate_run.ADOPT_STEP_ORDER`, the same order with `josh latest` added and the return dropped.
interface ReleasePlan {
	releases: ReadonlyArray<Release>
	origin: string
}

// One release's command under a step that repeats per release. The package name travels with it so
// a failure can say *which* toolkit failed: the run's report is one line per target, and `exit 1`
// alone would leave a two-toolkit upgrade with nothing to act on.
interface ToolkitCommand {
	package_name: string
	command: ReadonlyArray<string>
}

// Run one command per release under a single step, stopping at the first failure. The step is
// reported once, so a failing toolkit ends the sequence before the gate rather than leaving a
// half-upgraded tree to be verified.
function run_each(
	target: PropagateTarget,
	step: string,
	commands: ReadonlyArray<ToolkitCommand>,
): StepResult {
	for (const { package_name, command } of commands) {
		const result = spawn_step(target, step, command, NO_STDIN)

		if (!result.is_ok) {
			return {
				...result,
				detail: `${package_name}: ${command.join(' ')}: ${result.detail ?? 'failed'}`,
			}
		}
	}

	return { step, is_ok: true }
}

// One entry per step, so `run_each` stops a toolkit's lockfile repair after its failed install.
function upgrade_commands(
	plan: ReleasePlan,
	root: string = process.cwd(),
): ReadonlyArray<ToolkitCommand> {
	return plan.releases.flatMap((release) =>
		upgrade_command(release.package_name, release.version, root).map((command) => ({
			package_name: release.package_name,
			command,
		})),
	)
}

function sync_commands(plan: ReleasePlan): ReadonlyArray<ToolkitCommand> {
	return plan.releases.map((release) => ({
		package_name: release.package_name,
		command: sync_command(release.bin_name),
	}))
}

// A failure that left the consumer's tree clean says so, rather than inheriting the run's standing
// "changes left uncommitted" note: an upgrade refused before it wrote anything left nothing behind.
// A step that measured its own leftover keeps it, and an unreadable tree keeps the standing note.
function with_measured_leftover(target: PropagateTarget, result: StepResult): StepResult {
	const is_clean_failure =
		!result.is_ok && result.leftover === undefined && propagate_git.is_clean(target.path)

	return is_clean_failure ? { ...result, leftover: propagate_git_failure.NOTHING_LEFT } : result
}

// A step runner bound to one run. The issue number created for a target is kept here so the
// pull-request step can name it, without any module-level state to leak between runs.
function create_step_runner(plan: ReleasePlan): RunStep {
	const issue_numbers = new Map<string, string>()
	const handlers: Record<string, (target: PropagateTarget, step: string) => StepResult> = {
		[propagate_run.STEP_PRECHECK]: precheck_step,
		[propagate_run.STEP_UPGRADE]: (target, step) =>
			run_each(target, step, upgrade_commands(plan, target.path)),
		[propagate_run.STEP_SYNC]: (target, step) => run_each(target, step, sync_commands(plan)),
		[propagate_run.STEP_ISSUE]: (target, step) => issue_step(target, step, plan, issue_numbers),
		[propagate_run.STEP_PR]: (target, step) => pull_request_step(target, step, plan, issue_numbers),
		[propagate_run.STEP_RETURN]: return_step,
	}

	return (target: PropagateTarget, step: string): StepResult => {
		console.info(`  ${target.repo}: ${step}`)
		const handler = handlers[step]
		const result =
			handler === undefined
				? spawn_step(target, step, STEP_COMMANDS[step] ?? [])
				: handler(target, step)

		return with_measured_leftover(target, result)
	}
}

// The dry-run runner: it reports what each step would do and touches nothing.
function describe_step(target: PropagateTarget, step: string): StepResult {
	console.info(`  ${target.repo}: would run ${step}`)

	return { step, is_ok: true }
}

const propagate_steps = {
	JOSH_BIN,
	PROPAGATE_ORIGIN,
	RETURN_LEFTOVER,
	sync_command,
	upgrade_command,
	upgrade_commands,
	sync_commands,
	VERIFY_SCRIPT,
	issue_title,
	issue_body,
	plan_title,
	plan_body,
	parse_issue_number,
	evidence_body,
	pull_request_command,
	open_issue,
	precheck_step,
	create_step_runner,
	describe_step,
}

export type { Release, ReleasePlan }
export { propagate_steps }
