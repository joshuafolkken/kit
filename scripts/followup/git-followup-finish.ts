import { git_command } from '#scripts/git/git-command'
import { git_next_issues } from '#scripts/issue/git-next-issues'
import { issue_watch } from '#scripts/issue/issue-watch'
import { josh_command } from '#scripts/josh/josh-run'
import { lane_paths } from '#scripts/lane/lane-paths'
import { lane_registry } from '#scripts/lane/lane-registry'
import { review_attest } from '#scripts/review/review-attest'
import { review_final_round } from '#scripts/review/review-final-round'
import { review_stamps } from '#scripts/review/review-stamps'
import { run_hold } from '#scripts/run/hold/run-hold'
import { run_hold_ended } from '#scripts/run/hold/run-hold-ended'
import { run_progress_clock } from '#scripts/run/progress/run-progress-clock'
import { followup_completed } from './followup-completed'
import { parse_completed_issue_number } from './followup-issue-number'
import { git_followup_cleanup, type CleanupStep } from './git-followup-cleanup'
import { git_followup_pending } from './git-followup-pending'
import { git_followup_stages } from './git-followup-stages'

const MAIN_SYNC = 'main:sync'

// **The count of unreleased merges, not the project version**. The local `package.json` version
// reads as "the version this run just shipped", but children do not bump, so that number names the
// *previous* release and the reading is false. The count is
// the one `pnpm josh release` acts on, and it is printed here for the same reason it goes into the
// Telegram: a number that keeps climbing is a release nobody has run.
//
// Printed after the merge, and the count is read from a freshly fetched default branch — so this
// run's own merge is already in it and nothing here says otherwise, unlike the Telegram sent one step
// earlier from a tree the merge had not reached.
async function read_pending_release(): Promise<ReadonlyArray<string>> {
	const line = await git_followup_pending.pending_release_line({ is_merge_pending: false })

	return line === undefined ? [] : [line]
}

async function print_pending_release(): Promise<void> {
	const lines = await read_pending_release()

	for (const line of lines) console.info(line)
}

// #821: surface what to run next right where the completion is read. Printed before the project
// version line, which stays the final line of the console output by contract.
//
// Merged runs only, like the epic auto-close: on `--no-merge` the linked issue is still open
// and still the current task, so a "next" list would hide the one issue that matters.
async function read_next_issues(
	completed_issue_number: string | undefined,
	should_merge: boolean,
): Promise<ReadonlyArray<string>> {
	if (!should_merge) return []

	return await git_next_issues.fetch_next_issue_lines(
		parse_completed_issue_number(completed_issue_number),
	)
}

async function print_next_issues(completed_issue_number: string | undefined): Promise<void> {
	const lines = await read_next_issues(completed_issue_number, true)

	for (const line of lines) console.info(line)
}

// The tail printed once the workflow itself has finished. `print_pending_release`'s line stays last
// by contract, so anything added here goes above it.
//
// **The two reads need nothing from one another, so they go out together** (#5131), and the time
// they take is printed as a `completion` stage row: the stage block is already out by now, and an
// untimed tail is the fixed cost `josh ship --log` could not see. The row goes above the completion
// lines, because the pending-release line is the one that has to stay last.
async function print_completion(
	issue_number: string | undefined,
	should_merge: boolean,
): Promise<void> {
	const started_ms = performance.now()
	const [next_lines, release_lines] = await Promise.all([
		read_next_issues(issue_number, should_merge),
		read_pending_release(),
	])
	const duration_ms = performance.now() - started_ms

	console.info(
		git_followup_stages.format_stage({ name: git_followup_stages.STAGE.completion, duration_ms }),
	)
	console.info('')
	console.info(followup_completed.COMPLETED_LINE)
	for (const line of [...next_lines, ...release_lines]) console.info(line)
}

// A **merged** run ends here, and the round-1 review snapshot's lifetime is one run.
// `--no-merge` is not the end of one — the pull request is still open and
// the issue is still the current task, the same line `read_next_issues` and the epic auto-close
// already draw — and clearing there would be the unsafe direction: the next round-1 brief would find
// no record and write a fresh one against the already-fixed tree, which is the arm-A skip over
// unreviewed fix code the record exists to prevent.
function clear_round_one_snapshot(should_merge: boolean): void {
	if (should_merge) review_stamps.clear_round_one()
}

// Cleared beside the round-1 snapshot, and for the same reason: the contract's lifetime is one run,
// and a record left behind is the one the next run's check would read.
async function clear_review_target(should_merge: boolean): Promise<void> {
	if (!should_merge) return

	try {
		await review_attest.clear_here()
	} catch {
		/* a fresh `josh review:brief` replaces the record the next run reads */
	}
}

// The issue watch ends with the run it watched: a record left behind would make the next run's hook
// poll an issue that is no longer its own.
async function clear_issue_watch(should_merge: boolean): Promise<void> {
	if (!should_merge) return

	try {
		await issue_watch.clear_here()
	} catch {
		/* the next `josh run:entry` replaces the record */
	}
}

// The final-round marker is keyed by the issue, so one left behind would answer for a reopened
// issue's next run (joshuafolkken/kit#9267).
function build_final_round_steps(
	issue_number: string | undefined,
	should_merge: boolean,
): ReadonlyArray<CleanupStep> {
	const issue = parse_completed_issue_number(issue_number)

	if (!should_merge || issue === undefined) return []

	return [
		{
			label: 'The final-round marker',
			recovery: undefined,
			run: async () => {
				review_final_round.clear(issue)
			},
		},
	]
}

// The review records and the issue watch are one step of the tail: all are cleared by a merged run
// and none is worth reporting on its own.
async function clear_review_records(should_merge: boolean): Promise<void> {
	clear_round_one_snapshot(should_merge)
	await clear_review_target(should_merge)
	await clear_issue_watch(should_merge)
}

// The working-tree hold a typed entry point claims before it starts is released here, on the one seam every `fullrun` — and every child of an `epicrun` or a `queue` —
// passes through, so a finished run never leaves the next one locked out. **Gated on `should_merge`
// like the epic auto-close and the round-1 snapshot clear**: a `--no-merge` run has not finished, and
// its tree is still the one nobody else may start in.
//
// It swallows its own failure for the same reason the gate's in-flight marker does: the record must
// never decide whether a merged run reports success. A record that survives anyway expires on its own
// eight hours later, which is what covers an abnormally ended run.
//
// A run outside a lane is recorded before its hold goes, so `run:board` lists it in `✅ done`
// (joshuafolkken/kit#7525); a lane's hold is its `backlogrun` child's, which the board reads elsewhere.
function keep_ended(directory: string, target: string): void {
	if (lane_paths.lane_issue_of(process.cwd()) !== undefined) return

	run_hold_ended.record_ended(run_hold_ended.ended_path(directory), run_hold.read_hold(target))
}

async function release_worktree_hold(should_merge: boolean): Promise<void> {
	if (!should_merge) return

	try {
		const directory = await run_hold.worktree_directory()

		if (directory === undefined) return
		const target = run_hold.hold_path(directory)

		keep_ended(directory, target)
		run_hold.release_hold(target)
	} catch {
		/* the record expires on its own, and `pnpm josh run:release --force` clears it early */
	}
}

// A `run:progress` watcher outlives the turn that started it and, left alone,
// waits out its whole bound — up to an hour — after the run it was watching has already merged.
// Removing its liveness record here, on the same merge seam that releases the working-tree hold, lets
// the watcher read the record gone on its next tick and stop at once. **Keyed like the hold, on the
// work tree's own git directory** (`worktree_directory` is `directories[0]`), which is exactly the key
// the watcher resolved through `run_progress_read.stamp_target`, so the file removed is the file it
// wrote.
//
// It swallows its own failure like the hold release beside it, and needs no recovery command: the
// record is presence-only and the watcher's own bound ends it regardless, so it must never decide
// whether a merged run reports success.
//
// **A no-op in an `epicrun` / `queue` batch, and deliberately so.** A batch child starts no watcher
// of its own — the batch watcher is the parent's and outlives the child, which is still running the
// rest of the batch — so a child keyed on its own lane worktree finds no record here and removes
// nothing. The parent ends its own watcher on its stop, exactly as it starts it. This ends the
// watcher of a run whose followup merges and which owns one on the same work tree: a standalone
// `fullrun`.
async function end_progress_watcher(should_merge: boolean): Promise<void> {
	if (!should_merge) return

	try {
		const directory = await run_hold.worktree_directory()

		if (directory === undefined) return

		run_progress_clock.end_life(run_progress_clock.life_target_of(directory))
	} catch {
		/* the watcher's own bound ends it, so a record left behind costs at most one idle watcher */
	}
}

// **The steps are independent, and one of them failing must not discard the rest**.
// As bare statements, whichever threw first would end the process — and the hold release is the
// last of them, so a merged run would leave its working tree locked. The order is still the contract: `print_completion` ends with the
// unreleased-merge count, the final console line.
function build_report_steps(
	issue_number: string | undefined,
	should_merge: boolean,
): ReadonlyArray<CleanupStep> {
	return [
		// No `recovery`: the completion output is console text, which nothing re-prints.
		{
			label: 'The completion output',
			recovery: undefined,
			run: async () => {
				await print_completion(issue_number, should_merge)
			},
		},
	]
}

function build_record_steps(should_merge: boolean): ReadonlyArray<CleanupStep> {
	return [
		{
			label: 'The review records',
			recovery: undefined,
			run: async () => {
				await clear_review_records(should_merge)
			},
		},
		{
			label: 'The working-tree hold release',
			// **The forced spelling, because the run that wrote the record is this one and it is
			// ending**. A release names the run it belongs to, so a person
			// finishing this step by hand is releasing a record they did not write — the plain form
			// would answer `held` and remove nothing, which is a printed recovery that cannot recover.
			recovery: 'pnpm josh run:release --force',
			run: async () => {
				await release_worktree_hold(should_merge)
			},
		},
		{
			label: 'The progress watcher',
			// No recovery: the record is presence-only and the watcher's own bound ends it regardless,
			// so there is nothing a person types to finish this step by hand.
			recovery: undefined,
			run: async () => {
				await end_progress_watcher(should_merge)
			},
		},
	]
}

// **Only a main checkout already on the default branch is synced.** `main:sync` checks the default
// branch out, so on any other branch it would move another session's work out from under it.
async function is_on_default_branch(root: string): Promise<boolean> {
	const [current, default_branch] = await Promise.all([
		git_command.branch_at(root),
		git_command.get_default_branch(),
	])

	return current === default_branch
}

// The default branch the merge advanced is pulled into the main checkout here, so no caller runs
// `main:sync` as a step of its own after `followup` (#5941). **Run at the main repository root**:
// `main:sync` refuses inside a linked work tree, and a lane is where `followup` usually runs.
async function sync_main_checkout(should_merge: boolean): Promise<void> {
	if (!should_merge) return

	const root = await lane_registry.main_repository_root()

	if (!(await is_on_default_branch(root))) {
		console.info(`${MAIN_SYNC} skipped: ${root} is not on the default branch`)

		return
	}

	josh_command.require_success(await josh_command.josh_run_at([MAIN_SYNC], root), MAIN_SYNC)
}

// Last, after the hold release: a sync that fails or takes long must not keep the working tree held.
function build_sync_steps(should_merge: boolean): ReadonlyArray<CleanupStep> {
	return [
		{
			label: 'The main checkout sync',
			recovery: 'pnpm josh main:sync (in the primary checkout)',
			run: async () => {
				await sync_main_checkout(should_merge)
			},
		},
	]
}

function build_finish_steps(
	issue_number: string | undefined,
	should_merge: boolean,
): ReadonlyArray<CleanupStep> {
	return [
		...build_report_steps(issue_number, should_merge),
		...build_final_round_steps(issue_number, should_merge),
		...build_record_steps(should_merge),
		...build_sync_steps(should_merge),
	]
}

// The tail every invocation shares. Answers whether all of it completed, so a caller could report a
// partial tail; nothing acts on it yet, because a merged run has already succeeded and a cleanup that
// failed is reported where it failed.
//
// **Guarded only on a merged run**, the same gate the wrapup applies and from the same definition: a
// `--no-merge` run has merged nothing, so a failure in its tail is a failure of the run and still
// ends it.
async function finish(issue_number: string | undefined, should_merge: boolean): Promise<boolean> {
	return await git_followup_cleanup.run_guarded_steps(
		should_merge,
		build_finish_steps(issue_number, should_merge),
	)
}

const git_followup_finish = {
	finish,
	build_finish_steps,
	print_completion,
	print_next_issues,
	print_pending_release,
	clear_review_records,
	release_worktree_hold,
	end_progress_watcher,
	sync_main_checkout,
}

export { git_followup_finish }
