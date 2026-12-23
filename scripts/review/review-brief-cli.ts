import { agent_role_profile, type AgentProfile } from '#scripts/agent/agent-role-profile'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { bash_output_cap_reader } from '#scripts/document/bash-output-cap'
import { scoped_green } from '#scripts/gate/scoped-green'
import { change_base } from '#scripts/git/change-base'
import { changed_paths } from '#scripts/git/changed-paths'
import { git_branch } from '#scripts/git/git-branch'
import { git_command } from '#scripts/git/git-command'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { path_decision } from '#scripts/josh/path-decision'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_session_broker } from '#scripts/lane/lane-session-broker'
import { run_ship_review } from '#scripts/run/ship/run-ship-review'
import { wip_verdict_resume } from '#scripts/run/wip-verdict/wip-verdict-resume'
import { test_related_verdict } from '#scripts/test/test-related-verdict'
import { removed_tests_check, type Removal } from './removed-tests-check'
import { review_attest, type ReviewSlot } from './review-attest'
import { review_brief, type BriefStamps } from './review-brief'
import { review_checkout, type ReviewCheckout } from './review-checkout'
import { review_code_tree } from './review-code-tree'
import type { DiffParts } from './review-diff-parts'
import { review_diff_write } from './review-diff-write'
import { review_fix_round, type RecordedRound } from './review-fix-round'
import { review_interaction } from './review-interaction'
import { review_level, type ReviewLevel } from './review-level'
import { review_level_here } from './review-level-here'
import { review_record_store } from './review-record-store'
import { review_reviewed_tree } from './review-reviewed-tree'
import { review_round } from './review-round'
import { review_round_one_blobs } from './review-round-one-blobs'
import { review_round_one_skip } from './review-round-one-skip'
import { review_rubric_file } from './review-rubric-file'
import { review_spec_refusal } from './review-spec-refusal'
import { review_stamps } from './review-stamps'
import { review_tree } from './review-tree'
import { review_untouched_readers, type ReadersRead } from './review-untouched-readers'
import { selfcheck_dismiss } from './selfcheck-dismiss'

// `josh review:brief` — print the whole `/code-review` invocation, not just the level.
//
// The level is decided in-process by the `review_level` module and is also exposed on its own as
// `--level-only`, so the level a brief prints and the level `--level-only` answers can never
// disagree. What the full brief adds is everything else the forked review agent cannot find out for
// itself: whether the gate has passed **or is running** on this tree (the two are started together,
// so "still running" is the usual answer at this point), how this project runs its unit tests, and —
// on round 2 — which files the first round's fixes touched.

const USAGE = `Usage: josh review:brief [--round <${review_round.ROUND_CHOICES}> | --full-change] | --interaction | --level-only [--staged] [--json]`

// `review:level` folded in here: it was a second command deciding the same
// thing `review:brief` already prints on its first line, so it is now a mode of this one. `--level-only`
// answers the level alone — for a pre-commit review run outside any workflow — and, unlike the full
// brief, it never refuses on the scoped-green gate: the level takes no judgement and reads the changed
// paths and nothing else. `--staged` and `--json` are passed straight through, exactly as the old
// command took them.
const LEVEL_ONLY_FLAG = '--level-only'
const INTERACTION_FLAG = '--interaction'
const LEVEL_KEY = 'level'
const FIRST_ROUND = 1
const FAILURE_EXIT_CODE = 1

// **Printed on stderr, because stdout is the `/code-review` invocation and nothing else.** A kept
// record is not an error, but it is the one thing a second round-1 invocation has to be told: the
// delta it is about to be measured against was taken earlier than this call, and silence there is
// what made the retake invisible in the first place.
const KEPT_NOTE_PREFIX = 'Round-1 snapshot: kept the record taken at'

function kept_note(taken_at: string): string {
	return `${KEPT_NOTE_PREFIX} ${taken_at} rather than retaking it — the fix delta is measured from there, so everything changed since is reviewed rather than assumed away. Check that timestamp: a record left behind by an earlier run measures the delta from further back, which widens the round rather than narrowing it (joshuafolkken/kit#1441).`
}

// The snapshot is taken on round 1 only, and it is taken **before** the review reports, so the
// digests describe the implementation as the first round read it. Taking it again on round 2 would
// overwrite the very record the delta is measured against.
//
// **It is written once per run and never retaken**. Overwriting on every
// round-1 invocation put a wrong `skip` one command away: run a bare `josh review:brief` after round
// 1's fixes are in and the record is retaken against the fixed tree, the fix delta reads empty, and
// `josh review:round2` on a closed round 1 fires arm A on unreviewed fix code. Keeping the record the
// run already has removes that path outright — a second round-1 invocation reads it and leaves it
// alone, so every later reading of the delta is measured from before the fixes.
//
// **The record's lifetime is one run, and `josh followup` is what ends it** (`review-stamps.ts` →
// `clear_round_one`). That is the whole of "is this a new run or the same one", answered by the event
// that ends a run rather than by a proxy for it — and the two proxies considered were both rejected
// for pointing the wrong way when they are wrong. A record left behind by a run that never reached
// `followup` is measured from further back, so the next run's delta is **wider**: it costs a round 2
// rather than skipping one, which is the direction every uncertainty here has to fall.
//
// The write is swallowed for the same reason the gate's is: the brief has already been printed and
// is correct, so a temp-directory problem must not turn it into a non-zero exit. What a missing
// snapshot costs is a round 2 that reviews the whole change — wider, never narrower.
// **The base is recorded beside the file map**. The map is a diff against
// `change_base`, and `change_base` is recomputed on every invocation — so without the commit it was
// measured against, round 2 cannot tell a fix from a base that moved under it, and reports the
// difference between two incomparable sets as round 1's fixes.
// **Answers whether it wrote**, because the comment-free code record is taken only at that moment: a
// code record retaken over a kept snapshot would describe the fixed tree, the exact retake above.
function record_round_one(
	round: number,
	tree: Record<string, string>,
	base: string | undefined,
	target?: string,
): boolean {
	if (round !== FIRST_ROUND) return false

	try {
		const recorded = review_stamps.round_one_stamp.read(target)

		if (recorded !== undefined) {
			console.error(kept_note(recorded.taken_at))

			return false
		}

		const blobs = review_round_one_blobs.capture(Object.keys(tree))

		review_stamps.round_one_stamp.write(tree, { target, base, blobs })

		return true
	} catch {
		/* no record widens the next round rather than narrowing it */
		return false
	}
}

// **Recorded before it is printed, and the write is not swallowed**. The
// nonce the brief prints is a contract the run enforces later; a brief that printed one it had
// failed to record would hand the review a command that cannot succeed and the run a check that
// answers `not-required` — the guard gone, silently, which is the shape this whole record exists to
// remove.
//
// **Whether this is a resume is read first**: `record_target` drops the
// previous nonce's records, so asked afterwards the finished review would always read as absent. The
// findings file is keyed on `PROJECT_ROOT`, written by the ship's reviewer or by `review:submit`; a
// clean round in it narrows the next brief as a resume, wherever that round ran.
//
// **The narrowing is measured from the tree that review was briefed on**, and only when that record
// was written by the brief the pointer names: one left by an earlier brief is not the tree the
// finished review read, so the resume reads the whole change instead.
function findings_tree(checkout: ReviewCheckout): FileMapStamp | undefined {
	const { findings } = lane_session_broker.review_paths(PROJECT_ROOT)
	const briefed = review_stamps.briefed_stamp.read()

	if (briefed === undefined || !review_attest.is_briefed_since(briefed.taken_at, checkout.root)) {
		return undefined
	}

	const is_clean =
		review_attest.is_reviewed_on(checkout, findings, checkout.root) &&
		run_ship_review.is_clean_round_one(stamp_file.read_stamp_text(findings))

	return is_clean ? briefed : undefined
}

// **A recorded round narrows first**, from the tree `review:record` wrote it on — a lane's review
// before the ship writes no findings file, and its fixes are in that tree (joshuafolkken/kit#4620).
// Else a wip branch's recorded verdict, so a change added after it is reviewed from that tree on
// (joshuafolkken/kit#9302).
function attested_tree(checkout: ReviewCheckout): FileMapStamp | undefined {
	return (
		review_reviewed_tree.resume_point(checkout) ??
		findings_tree(checkout) ??
		wip_verdict_resume.resume_point(checkout.branch)
	)
}

function slot_of(interaction: ReadonlyArray<string> | undefined): ReviewSlot {
	const { CODE, INTERACTION } = review_attest.REVIEW_SLOT

	return interaction === undefined ? CODE : INTERACTION
}

async function open_contract(slot: ReviewSlot): Promise<{
	checkout: ReviewCheckout
	nonce: string
	resumed_from: FileMapStamp | undefined
	fix_round: RecordedRound | undefined
}> {
	const checkout = await review_checkout.read_checkout()
	const is_code = slot === review_attest.REVIEW_SLOT.CODE
	const resumed_from = is_code ? attested_tree(checkout) : undefined
	const fix_round = is_code ? review_fix_round.resume(checkout) : undefined
	// Keyed on the root git just answered with, never on `process.cwd()`: the check made before the
	// merge asks git the same question, and the two hash different keys the moment one of them runs
	// from a subdirectory — a mismatch that would drop the guard with nothing printed.
	const { findings } = lane_session_broker.review_paths(PROJECT_ROOT, slot)
	const nonce = review_attest.record_target(checkout, checkout.root, slot, findings)

	return { checkout, nonce, resumed_from, fix_round }
}

// Retaken on every code brief, after the pointer it pairs with. Swallowed:
// a record that failed to write predates the next pointer, so the resume widens rather than narrows.
function record_briefed(tree: Record<string, string>, base?: string): void {
	try {
		const blobs = review_round_one_blobs.capture(Object.keys(tree))

		review_stamps.briefed_stamp.write(tree, { base, blobs })
	} catch {
		/* no record widens the resume rather than narrowing it */
	}
}

interface ComposeRequest {
	level: ReviewLevel
	is_full_change?: boolean | undefined
	round: number
	paths: ReadonlyArray<string>
	tree: Record<string, string>
	base: string
	profile: AgentProfile
	interaction?: ReadonlyArray<string> | undefined
}

// **Swallowed, and the brief keeps its target line**: parts that could not be
// written leave the reviewer the whole `git diff` to read, which costs truncated output rather than
// scope — the direction every failure here falls.
async function read_diff(
	root: string,
	base: string,
	paths: ReadonlyArray<string>,
): Promise<{ parts: DiffParts; cap: number } | undefined> {
	const cap = bash_output_cap_reader.bash_output_cap(root)

	try {
		return { parts: await review_diff_write.write_parts({ root, base, paths, cap }), cap }
	} catch {
		return undefined
	}
}

// **Swallowed, and the brief omits the list**: `josh ship` and `followup` read the same list again
// and refuse on a failure, so the merge never rests on this reading.
async function read_removed_tests(): Promise<Removal | undefined> {
	try {
		return await removed_tests_check.read()
	} catch {
		return undefined
	}
}

// **Swallowed, and the brief omits the list**: a dismissal it cannot read leaves the stale line for
// the reviewer's own `prose:stale` run (joshuafolkken/kit#9993).
async function read_dismissed(root: string): Promise<Array<string> | undefined> {
	try {
		const key = review_record_store.key_of_branch(await git_command.branch())
		const dismissed = await selfcheck_dismiss.recorded(root, key)

		return dismissed.map((dismissal) => selfcheck_dismiss.described(dismissal))
	} catch {
		return undefined
	}
}

// **A failure is marked, and the brief says the list could not be read** — never an empty list,
// which would read as a change with no reader outside it.
async function read_readers(
	root: string,
	base: string,
	paths: ReadonlyArray<string>,
): Promise<ReadersRead> {
	try {
		return await review_untouched_readers.read({ root, base, paths })
	} catch {
		return review_untouched_readers.FAILED_READ
	}
}

function read_stamps(): BriefStamps {
	return {
		gate: review_stamps.gate_stamp.read(),
		in_flight: review_stamps.in_flight_stamp.read(),
		round_one: review_stamps.round_one_stamp.read(),
		test_related: review_stamps.test_related_stamp.read(),
	}
}

async function compose_brief(request: ComposeRequest): Promise<string> {
	const { round, paths, tree, base, profile, interaction } = request
	// The interaction review reads the whole change, never a resume's narrowing (joshuafolkken/kit#4276).
	const contract = await open_contract(slot_of(interaction))

	return review_brief.compose({
		is_full_change: request.is_full_change,
		level: request.level,
		profile,
		round,
		tree,
		stamps: read_stamps(),
		// Resolved by the caller rather than printed as a `$(…)` the forked agent would expand: a
		// subshell that fails expands to nothing, and the bare `git diff` left behind lists only the
		// unstaged working tree — a review silently narrowed to a fraction of the change.
		// One reading is shared with the record written below, so the commit
		// the map is stored against is the same one the brief printed.
		base,
		rubric_path: review_rubric_file.path_for(contract.checkout.root, paths, round),
		...contract,
		diff: await read_diff(contract.checkout.root, base, paths),
		readers: await read_readers(contract.checkout.root, base, paths),
		removed_tests: await read_removed_tests(),
		dismissed: await read_dismissed(contract.checkout.root),
		interaction,
		high_cited: review_reviewed_tree.high_cited(),
	})
}

// **What is printed and what is recorded are two readings of one thing**.
// `commit` is what the record stores and round 2 compares, and it has to be a commit: `change_base`
// degrades to the default-branch *name* when `merge-base` cannot answer, and two rounds storing that
// same name compare equal while the ref moves under them — the guard failing open, which is the
// failure it exists to prevent. Where it cannot be resolved the printed command keeps `change_base`'s
// answer, which still runs, and the record is written without a base so the next round widens.
async function read_bases(): Promise<{ base: string; commit: string | undefined }> {
	const commit = await change_base.resolved_through_merge()

	return { base: commit ?? (await git_command.change_base()), commit }
}

// **The refusal goes to stderr and the exit code, never into the brief**.
// A line printed inside a brief is read by the review agent as one more fact about the tree; what has
// to happen here is that no brief is composed at all, since composing one is what starts round 1 —
// and this command is where `review:attest` mints the nonce a round is counted against, so there is
// no countable round that does not pass through it. Nothing is recorded either: writing the round-1
// snapshot against a tree the scoped checks have never read would measure round 2's delta from it.
function report_error(message: string): number {
	console.error(message)

	return FAILURE_EXIT_CODE
}

// The level alone, over `path_decision` — the same reading `review:round2` shares — so `--staged`,
// `--json` and the usage handling are the ones the old command had, not a second copy.
async function run_level(argv: ReadonlyArray<string>): Promise<number> {
	return await path_decision.run_path_decision(argv, {
		usage: USAGE,
		key: LEVEL_KEY,
		decide: async (paths, is_staged) => await review_level_here.level_of(paths, is_staged),
		explain: review_level.format_reason,
	})
}

interface ChangeReading {
	level: ReviewLevel
	base: string
	commit: string | undefined
	paths: ReadonlyArray<string>
	tree: Record<string, string>
}

type Emit = (text: string) => void

function refusal_for_round(reading: ChangeReading, round: number): string | undefined {
	const { tree, commit } = reading
	const refusal = scoped_green.refusal_for(tree, commit)

	if (refusal === undefined || round === FIRST_ROUND) return refusal

	return scoped_green.refusal_for(tree, commit, { test: test_related_verdict.touched_target() })
}

// **A round past 2 belongs to the wip flow** (`wip:finish --round <n>`): an Issue run's ship counts only
// its whole-change round 2 as final (`review-final-record.ts`), so a round-3 record there never marks the
// cap spent and the ship would run another round past it. An Issue run is read from the branch's number.
async function issue_run_refusal(round: number): Promise<string | undefined> {
	if (round <= review_round.SECOND_ROUND) return undefined
	const branch = await git_command.branch()

	if (git_branch.issue_from_branch(branch) === undefined) return undefined

	return `review:brief refused: round ${String(round)} is the wip flow's — an Issue run (branch \`${branch}\`) ends at its whole-change round ${String(review_round.SECOND_ROUND)} (\`prompts/review.md\` → "Review round cap")`
}

async function round_refusal(reading: ChangeReading, round: number): Promise<string | undefined> {
	return (await issue_run_refusal(round)) ?? refusal_for_round(reading, round)
}

// One reading, used by every half below. Read twice, the level could describe a different change from
// the digests printed beside it — and it would cost four git spawns to do so.
async function read_change(): Promise<ChangeReading> {
	const { base, commit } = await read_bases()
	const paths = await changed_paths.read_changed_paths(false)
	const tree = await review_tree.read_changed_tree(paths)

	return { base, commit, paths, tree, level: await review_level_here.level_of(paths) }
}

async function record_review(
	round: number,
	tree: Record<string, string>,
	commit: string | undefined,
): Promise<void> {
	const is_snapshot_written = record_round_one(round, tree, commit)

	if (is_snapshot_written) await review_code_tree.record(Object.keys(tree), commit)
	record_briefed(tree, commit)
	review_round.record(round)
}

// An interaction brief records nothing: the round-one and briefed stamps describe `/code-review`'s
// round, which already ran, and retaking them would move the delta round 2 is measured from.
type ReviewOptions = Pick<ComposeRequest, 'interaction' | 'is_full_change'>

async function run_review(
	round: number,
	reading: ChangeReading,
	emit: Emit,
	options: ReviewOptions = {},
): Promise<number> {
	const { commit, tree } = reading
	const refusal = await round_refusal(reading, round)

	if (refusal !== undefined) return report_error(refusal)
	const resolved = agent_role_profile.resolve_review(round, process.env)

	if (resolved.kind === 'rejected') return report_error(resolved.note)
	agent_role_profile.warn_of_default()
	emit(await compose_brief({ ...reading, round, profile: resolved.profile, ...options }))
	if (options.interaction === undefined) await record_review(round, tree, commit)

	return 0
}

// The interaction review's brief (joshuafolkken/kit#4276): `/code-review`'s round-1 brief over the
// whole change, with the role and the run-tooling paths appended. Not due, it says so and exits 0.
//
// **An issue update taken in after round 1's brief refuses it**: this brief is minted on its own slot
// beside round 1's (joshuafolkken/kit#4672), so it is refused here rather than briefed over an earlier
// specification round 1 read. An owed whole-change round 2 lifts that (`review-spec-refusal.ts`).
async function run_interaction(emit: Emit): Promise<number> {
	const reading = await read_change()
	const targets = review_interaction.due_paths(reading.paths)

	if (targets.length === 0) {
		emit(review_interaction.NOT_DUE_LINE)

		return 0
	}

	const stale = await review_spec_refusal.interaction_refusal()

	if (stale !== undefined) return report_error(stale)

	return await run_review(FIRST_ROUND, reading, emit, { interaction: targets })
}

// The scoped-green refusal a brief on this tree would print, read without composing one — so
// `josh run:review` refuses before it launches anything beside the brief (joshuafolkken/kit#4828).
async function scoped_refusal(): Promise<string | undefined> {
	const { tree, commit } = await read_change()

	return scoped_green.refusal_for(tree, commit)
}

// **A reviewer never mints a brief** (joshuafolkken/kit#5113): every brief takes a fresh nonce and drops
// the previous one's records, so a reviewer that re-briefs after attesting erases the attestation its
// supervisor is about to check, and a finished review reads as none. `--level-only` mints nothing.
const REVIEWER_REFUSAL =
	'review:brief refused: this is a reviewer session (JOSH_AGENT_ROLE=reviewer). A new brief would drop the attestation this review already left — review the brief you were handed and report.'

async function run_brief(argv: ReadonlyArray<string>, emit: Emit): Promise<number> {
	if (argv.length === 0) {
		return await review_round_one_skip.run(
			await review_round_one_skip.eligible_issue(),
			async (round, is_full_change) =>
				await run_review(round, await read_change(), emit, { is_full_change }),
		)
	}

	if (argv.length === 1 && argv[0] === INTERACTION_FLAG) return await run_interaction(emit)

	const round = review_round.parse_round(argv)

	if (round === undefined) return report_error(USAGE)

	const is_full_change = argv.includes(review_round.FULL_CHANGE_FLAG)

	return await run_review(round, await read_change(), emit, { is_full_change })
}

// `emit` takes the brief: `josh run:review` writes it to a file, because its two briefs together exceed
// the Bash output cap (joshuafolkken/kit#4863). `run` prints it.
async function run_to(argv: ReadonlyArray<string>, emit: Emit): Promise<number> {
	if (argv[0] === LEVEL_ONLY_FLAG) return await run_level(argv.slice(1))
	if (agent_session_role.is_reviewer()) return report_error(REVIEWER_REFUSAL)

	return await run_brief(argv, emit)
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
	return await run_to(argv, console.info)
}

const review_brief_cli = {
	attested_tree,
	FIRST_ROUND,
	format_reason: review_level.format_reason,
	KEPT_NOTE_PREFIX,
	parse_round: review_round.parse_round,
	read_stamps,
	record_review,
	record_round_one,
	report_error,
	run,
	run_to,
	scoped_refusal,
}

export type { Emit }
export { review_brief_cli }
