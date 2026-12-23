import { agent_profile_schema, type AgentProfile } from '#scripts/agent/agent-profile-schema'
import { file_map_stamp, type FileMapStamp } from '#scripts/josh/file-map-stamp'
import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { removed_tests, type Removal } from './removed-tests'
import { review_brief_paths } from './review-brief-paths'
import { review_checkout, type ReviewCheckout } from './review-checkout'
import { review_diff_parts, type DiffParts } from './review-diff-parts'
import { review_fix_hunks } from './review-fix-hunks'
import { review_fix_round, type RecordedRound } from './review-fix-round'
import { review_interaction } from './review-interaction'
import { review_round } from './review-round'
import { review_untouched_readers, type ReadersRead } from './review-untouched-readers'

// The text `josh review:brief` prints — the `/code-review` invocation, composed from what the run
// already knows.
//
// **Why a command and not a paragraph in `prompts/review.md`.** `/code-review` runs in a forked
// process and reads none of this repository's documents; the only thing that reaches it is the
// argument it is invoked with. Without it a round re-runs the unit suite `josh gate` just passed,
// fumbles the runner (`npx vitest`, then a retry), and round 2 re-reads the whole diff — a rule
// written **in a document the agent never opens** cuts nothing.
//
// **What is mechanical and what is only an instruction.** The round-2 target is mechanical: the
// paths are computed from a digest comparison and handed over as the scope. The "already verified"
// block is an instruction — the agent has a shell and can run whatever it likes — so the effect of
// that half is measured, never assumed.

const TEST_COMMAND_LINE =
	'- The unit suite is `pnpm josh test:unit`. Do not reach for `npx vitest`; it is not how this project runs them.'
// The self-check's question 2 ("Prose matches the code", `prompts/review.md`) as one command.
const PROSE_STALE_LINE =
	'- Self-check 2, prose matches the code: `pnpm josh prose:stale` lists each removed name, command, constant or heading docs, prompts or comments still name.'
const DISMISSED_HEADING = '  - Dismissed by the author — check each is a false positive:'

// **The checkout block, and why the target below names a path instead of assuming one**.
// `/code-review` is forked by the harness and inherits the session's
// working directory, so during a lane run it starts in a tree that holds the previous child's
// already-merged code. Reading that tree, it finds nothing wrong and says so — and the run reads
// that silence as a clean review. Neither half of this block is a paragraph a person has to remember
// to type: the path is generated from `git rev-parse --show-toplevel` in the checkout the run is
// implementing in, and the nonce is written to a record before it is printed.
// **The root is interpolated rather than left as a placeholder.** Every other path this brief prints
// is absolute for one reason — a forked agent resolves a relative path against its own tree — and a
// literal `<path>` in the line that says *how* to run the commands undoes exactly that: copied
// verbatim it fails, and the agent falls back to the checkout it inherited, which is the wrong one.
function checkout_warning(root: string): string {
	return `You do not inherit that working directory. Run every command for this review against it — \`git -C ${root} …\` — and read no file outside it.`
}

function attest_line(nonce: string): string {
	return `Attest before you report: run \`pnpm josh review:attest ${nonce}\` from the checkout you actually read. A non-zero exit means it was not the one above — report \`REVIEW TARGET MISMATCH\` and no findings. Never report "no findings" without that command having passed: a review of the wrong tree finds nothing wrong, and the run cannot tell that apart from approval (joshuafolkken/kit#1522).`
}

// **The rubric is handed over by path, not pasted in**. `/code-review` runs
// in a forked process that reads none of this repository's documents, so the severity tests, the nine
// categories and the output format never reached it — the review scored the diff on whatever the
// forked skill happened to carry. The reviewer has file access (it already runs `git -C <root> …` and
// `pnpm josh review:attest`), so the brief names the rubric's absolute path and requires it be read
// and applied before anything is reported. Absolute because a forked agent resolves a relative path
// against the tree it was spawned in, which is the wrong one during a lane run.
//
// **The path is the kit package's, not the review checkout's**. The rubric
// ships inside the kit package (`node_modules/@joshuafolkken/kit/prompts/`), not in a consumer's own
// tree — so deriving it from the review checkout root pointed at a `prompts/` a `docs/`-less consumer
// never receives, and the review ran without the scoring rules. The caller resolves it against the
// package directory instead and hands the absolute path in.
const RUBRIC_RELATIVE_PATH = 'prompts/review-rubric.md'

function rubric_line(rubric_path: string): string {
	return `Rubric: read \`${rubric_path}\` first, with the Read tool rather than \`cat\` — it is larger than the Bash output cap, so a Bash print comes back truncated (joshuafolkken/kit#2963) — and apply it: it is the severity tests, the round output format, the nine categories and the stop conditions this review is scored against. You do not carry them otherwise, so a review that skips it is scored on the wrong rules.`
}

function checkout_block(checkout: ReviewCheckout, nonce: string): string {
	return [
		`Checkout: ${review_checkout.describe_checkout(checkout)}`,
		checkout_warning(checkout.root),
		attest_line(nonce),
	].join('\n')
}

// `-C <root>` rather than a bare `git diff`, so the command works from whatever directory the
// forked agent happens to be sitting in rather than only from the right one.
//
// **The base is the merge base, not `main` itself**. A linked work tree
// shares the `main` ref with every other lane, so a two-dot `git diff main` run in an unmerged lane
// lists whatever another lane merged in the meantime — in reverse. This line is a command the forked
// agent runs, so printing the old spelling would hand it exactly the mixed-in listing the reading
// itself no longer produces.
//
// **The base is resolved here and embedded as a value, never printed as a `$(…)` substitution.** A
// subshell that fails expands to the empty string, and `git -C <root> diff` with no revision exits 0
// listing only the *unstaged* working tree — so a `merge-base` that could not answer would silently
// narrow the review to a fraction of the change and the agent would report "no findings" on code it
// never read. `git_command.change_base` already degrades to the default branch name instead, which
// is the previous command and fails loudly rather than open.
function whole_change_target(root: string, base: string): string {
	const command = `git -C ${root} diff ${base}`

	return `Target: the whole change — \`${command}\` plus the untracked files beside it.`
}

// Every round after the first, up to the cap, is this same pass: its delta is measured from round 1.
const ROUND_TWO_HEADING =
	'A verification round — a pass over the fix delta since round 1, not another full review.'

const ROUND_TWO_QUESTION =
	'Ask whether each finding of the round before closed and whether the fix itself introduced a defect. Do not re-read the parts of the diff no fix touched.'

function no_snapshot_line(root: string, base: string): string {
	return `No round-1 snapshot was recorded, so the fix delta cannot be named. ${whole_change_target(root, base)}`
}

const EMPTY_DELTA_LINE =
	'The fix delta is empty — nothing changed since round 1, so there is nothing for a verification pass to read.'

const NOT_VERIFIED_LINE =
	'Not verified: `pnpm josh gate` has not passed on this exact tree. Nothing here claims lint, the type check, the spell check or the unit tests are green.'

// Named so the caller and the test agree on the sentence without either restating it: a brief that
// says the gate passed when it did not is the one failure this whole record exists to prevent.
//
// The stamp comes back rather than a boolean so the caller reaches `taken_at` on a value it has
// already narrowed — a record that does not describe this tree has no timestamp worth printing, and
// the two answers should not be reachable through the same variable.
function matching_stamp(
	stamp: FileMapStamp | undefined,
	tree: Record<string, string>,
): FileMapStamp | undefined {
	if (stamp === undefined || file_map_stamp.changed_since(stamp, tree).length > 0) return undefined

	return stamp
}

// **Past the cap, "all passed" is untrue** (joshuafolkken/kit#10077): the gate ran only the related test
// files up to `MAX_TEST_FILES` and left the rest to CI, so the sentence names the count instead — a red
// test past the cap went through two review rounds under "all passed".
function verified_line(taken_at: string, deferred_note?: string): string {
	const head = `Already verified — do not re-run these:\n- lint, the type check, the spell check and the unit tests`

	if (deferred_note === undefined) {
		return `${head} all passed on this exact tree at ${taken_at} (\`pnpm josh gate\`).`
	}

	return `${head} it ran passed on this exact tree at ${taken_at} (\`pnpm josh gate\`) — not every related test: ${deferred_note}; CI runs the rest.`
}

// **The in-flight sentence claims no result, and that is the point**. The
// gate and this review are started together, so the honest thing to say is that a gate is running —
// not that it passed. What it forbids is re-running the unit suite, which is wasted whether the gate
// ends green or red, and it names who joins the result so the reader knows the check is not being
// skipped.
function in_flight_line(taken_at: string): string {
	return `Running now — do not re-run these:\n- \`pnpm josh gate\` started against this exact tree at ${taken_at} and has not recorded a result. Lint, the type check, the spell check and the unit tests are being run beside this review; the run joins that result before it commits, and it is that result — never one you produce here — that gates the merge. Nothing here claims any of them are green.`
}

// **The marker asserts a live process, so matching the tree is not enough.** `josh gate` clears it in
// a `finally`, and a `finally` does not run when the gate is killed — Ctrl-C, Stop, SIGTERM — so an
// interrupted gate leaves the file on disk with the tree it was reading still intact. Believed on the
// digests alone it would say a gate is running for as long as nobody edits that tree, about a process
// that no longer exists: exactly the state the record must never describe.
//
// **The written pid alone did not separate the two**. It names whatever holds
// that number now, so once the operating system reissued it the abandoned marker passed the liveness
// probe again and this line went back to printing `Running now` about nothing — the same untrue
// sentence, reached by a longer route. The record therefore carries the writing process's start time
// beside its pid, and `is_writer_running` requires the pair. A marker carrying neither, or one whose
// platform cannot report a start time, is read as not running and falls back to `Not verified`.
function live_marker(
	stamp: FileMapStamp | undefined,
	tree: Record<string, string>,
): FileMapStamp | undefined {
	const matched = matching_stamp(stamp, tree)

	if (!file_map_stamp.is_writer_running(matched)) return undefined

	return matched
}

// **Matching digests are not enough for the green claim**. The map covers
// the paths the change makes changed, so a merge of the default branch that touches nothing the
// branch touches leaves every digest identical while the tree gains code the gate never read —
// and the brief would tell the reviewer that lint, the type check, the spell check and the unit tests
// passed on "this exact tree". The gate already records the commit it measured against, and
// `gate-skip.ts` already refuses reuse on it; this is the same refusal for the same record.
//
// **The in-flight marker is deliberately left alone.** It carries no base, and it claims no result:
// the worst a moved base does there is report that a gate is running, which is true.
function green_stamp(
	stamp: FileMapStamp | undefined,
	tree: Record<string, string>,
	base: string,
): FileMapStamp | undefined {
	const matched = matching_stamp(stamp, tree)

	if (matched === undefined || !file_map_stamp.describes_base(matched, base)) return undefined

	return matched
}

// Green first: a matching gate stamp is a proven result, and a gate running beside it can only be a
// second one over the same unverified tree.
// The deferred count comes from the `test:related` green record of this same tree — the unit step the
// gate ran or reused wrote it there (`test-related-deferred.ts`).
function gate_line(
	stamps: Pick<BriefStamps, 'gate' | 'in_flight' | 'test_related'>,
	tree: Record<string, string>,
	base: string,
): string {
	const green = green_stamp(stamps.gate, tree, base)
	const related = green_stamp(stamps.test_related, tree, base)

	if (green !== undefined) {
		return verified_line(green.taken_at, test_related_deferred.stamp_note(related))
	}

	const running = live_marker(stamps.in_flight, tree)

	if (running !== undefined) return in_flight_line(running.taken_at)

	return NOT_VERIFIED_LINE
}

const { format_paths, high_fix_lines } = review_brief_paths

// **An empty target has two readings, and only one of them is "nothing changed"**.
// Since the delta is intersected with the change, round 1's fixes can be
// real and still leave no target — a fix that reverts a file to its base content takes that path out
// of `git diff` altogether. Printing "nothing changed since round 1" there would contradict the
// `Not in this change` list directly below it, which is the self-disagreement this whole change
// exists to remove.
const NOTHING_LEFT_LINE =
	'The fix delta is empty once reconciled against this change — every path the comparison offered has left it, so there is nothing here for a verification pass to read.'

function round_two_target(root: string, scope: RoundTwoScope): string {
	if (scope.target.length > 0) {
		return `Target: only these files, which are the ones round 1's fixes changed:\n${format_paths(root, scope.target)}`
	}

	return scope.dropped.length > 0 ? NOTHING_LEFT_LINE : EMPTY_DELTA_LINE
}

// **What round 2 is sent to read, reconciled against the change it is meant to cover**.
// The delta alone is not that list. It is the difference between two file
// maps, each one a diff against `change_base` **as it stood when that map was taken**, so the record
// must name which commit that was. Move the base between the rounds, which is exactly what a
// resumed run's merge of the default branch does, and the two maps stop covering the same set of
// paths: their difference then names files the branch never touched and misses files it did.
//
// The three fields are the whole reconciliation, and the run needs all three rather than the first:
// `target` is what to read, `dropped` is what the comparison offered that this change does not
// contain, and `carried` counts what this change contains that round 1 already read. A brief that
// printed `target` alone would still be silently disagreeing with `git diff` — the failure the Issue
// was filed on — it would just be disagreeing in a smaller way.
//
// **`recorded_at` is present exactly when the round is narrow.** It is the timestamp of the record the
// delta was measured from, and its absence is what says the round was widened — so the block below
// branches on this one decision rather than making a second one of its own.
interface RoundTwoScope {
	recorded_at: string | undefined
	target: ReadonlyArray<string>
	dropped: ReadonlyArray<string>
	carried: ReadonlyArray<string>
}

function sorted_names(names: ReadonlyArray<string>): ReadonlyArray<string> {
	return [...names].toSorted((left, right) => left.localeCompare(right))
}

// A record that cannot be compared widens the round to the whole change rather than narrowing it, so
// every path the change touches is a target — the same direction as for a missing record, extended
// to a record that is present and unusable.
function whole_change_scope(tree: Record<string, string>): RoundTwoScope {
	return {
		recorded_at: undefined,
		target: sorted_names(Object.keys(tree)),
		dropped: [],
		carried: [],
	}
}

// `tree`'s keys are this change's paths — `git diff <base>` plus the untracked files beside it — so
// intersecting against them is what keeps a path the change does not contain out of the target.
function delta_scope(
	delta: ReadonlyArray<string>,
	tree: Record<string, string>,
	recorded_at: string,
): RoundTwoScope {
	const target = delta.filter((name) => Object.hasOwn(tree, name))

	return {
		recorded_at,
		target,
		dropped: delta.filter((name) => !Object.hasOwn(tree, name)),
		carried: sorted_names(Object.keys(tree).filter((name) => !target.includes(name))),
	}
}

// A type predicate rather than two spellings of the same condition: the scope and the printed block
// must never disagree about whether the record was usable.
function is_comparable(snapshot: FileMapStamp | undefined, base: string): snapshot is FileMapStamp {
	return snapshot !== undefined && file_map_stamp.describes_base(snapshot, base)
}

function round_two_scope(
	snapshot: FileMapStamp | undefined,
	tree: Record<string, string>,
	base: string,
): RoundTwoScope {
	if (!is_comparable(snapshot, base)) return whole_change_scope(tree)

	return delta_scope(file_map_stamp.changed_since(snapshot, tree), tree, snapshot.taken_at)
}

const BASE_MOVED_PREFIX = 'The change base moved since round 1 was recorded'

function base_moved_line(snapshot: FileMapStamp, root: string, base: string): string {
	const recorded = snapshot.base ?? 'a commit it did not record'

	return `${BASE_MOVED_PREFIX} — round 1 measured this change against ${recorded}, this round measures it against ${base}. The two file maps therefore cover different sets of files, and their difference is not the fix delta. ${whole_change_target(root, base)}`
}

function widened_line(snapshot: FileMapStamp | undefined, root: string, base: string): string {
	if (snapshot === undefined) return no_snapshot_line(root, base)

	return base_moved_line(snapshot, root, base)
}

function dropped_line(root: string, dropped: ReadonlyArray<string>): string {
	return `Not in this change, so not a target here — the comparison offered them and \`git diff\` does not list them:\n${format_paths(root, dropped)}`
}

function carried_line(root: string, base: string, count: number): string {
	return `${String(count)} further file(s) this change touches are byte-identical to round 1 and were read there, so they are deliberately out of scope. Reconcile before you report: \`git -C ${root} diff --name-only ${base}\` plus the untracked files beside it is this change, and every path in it is either a target above or one of those.`
}

function reconciliation(root: string, base: string, scope: RoundTwoScope): ReadonlyArray<string> {
	return [
		...(scope.dropped.length > 0 ? [dropped_line(root, scope.dropped)] : []),
		...(scope.carried.length > 0 ? [carried_line(root, base, scope.carried.length)] : []),
	]
}

// The snapshot's own timestamp, printed rather than assumed. The record is round 1's own — written once per run, and kept by a later round-1 invocation rather than retaken
// against the fixed tree — so this line says how far back the target below is measured from. A record
// left behind by a run that never reached `josh followup` makes the target wider, and its timestamp is
// the only thing that shows that from here.
function narrow_block(
	recorded_at: string,
	scope: RoundTwoScope,
	root: string,
	base: string,
): string {
	return [
		ROUND_TWO_HEADING,
		`Round 1 was recorded at ${recorded_at}.`,
		round_two_target(root, scope),
		...reconciliation(root, base, scope),
		ROUND_TWO_QUESTION,
	].join('\n')
}

// `undefined` for the snapshot and "the whole change" as the answer: a missing record must widen the
// review, never narrow it. A brief that silently reviewed nothing would be the cheapest possible run
// and the most dangerous.
function round_two_block(
	snapshot: FileMapStamp | undefined,
	tree: Record<string, string>,
	root: string,
	base: string,
): string {
	const scope = round_two_scope(snapshot, tree, base)

	if (scope.recorded_at === undefined) {
		return `${ROUND_TWO_HEADING}\n${widened_line(snapshot, root, base)}`
	}

	return narrow_block(scope.recorded_at, scope, root, base)
}

// **A resumed round 1 reads what changed since the attested review, reusing round 2's reconciliation**.
// A ship that stopped and was re-issued briefed the whole change again, so
// the reviewer re-read every file the attested review had just read. The scope is the comparison round
// 2 makes, measured from the tree that review was briefed on. Every reading that cannot narrow falls back to the whole
// change: no record, a moved base, or an empty target. An empty target is included because a resumed
// review that read nothing would report a clean verdict over the one already recorded.
interface BriefStamps {
	gate: FileMapStamp | undefined
	in_flight: FileMapStamp | undefined
	round_one: FileMapStamp | undefined
	// The `test:related` green record, read for the count it left to CI (joshuafolkken/kit#10077).
	test_related?: FileMapStamp | undefined
}

interface BriefInput {
	is_full_change?: boolean | undefined
	level: string
	profile?: AgentProfile
	round: number
	tree: Record<string, string>
	stamps: BriefStamps
	checkout: ReviewCheckout
	nonce: string
	// The commit the change is measured against, resolved by the caller so the printed target carries
	// a value rather than a subshell that can fail open.
	base: string
	// The rubric's absolute path, resolved by the caller against the kit package rather than the review
	// checkout, so it resolves in a consumer that ships no `prompts/` of its own.
	rubric_path: string
	// The tree a finished, clean review of this branch was briefed on, so round 1 is a resume.
	// Absent, round 1 reads the whole change.
	resumed_from?: FileMapStamp | undefined
	fix_round?: RecordedRound | undefined
	// The files a recorded High cites (`review_reviewed_tree.high_cited`), named in round 2 as the
	// High's fix. Absent or empty, no line.
	high_cited?: ReadonlyArray<string> | undefined
	// The change written as parts under the Bash output cap. Absent when the
	// write failed, and the target line alone then names the change.
	diff?: { parts: DiffParts; cap: number } | undefined
	// The tests the change removes, listed for the reviewer to account for. Absent or empty, no section.
	removed_tests?: Removal | undefined
	// The run-tooling paths an interaction review is briefed on (joshuafolkken/kit#4276). Absent, the
	// brief is `/code-review`'s alone.
	interaction?: ReadonlyArray<string> | undefined
	// The readers outside the diff of each exported name it edits (joshuafolkken/kit#4515). A failed
	// read is printed as one; absent or empty, no section.
	readers?: ReadersRead | undefined
	// The q2 stale lines the author dismissed with `review:selfcheck --dismiss` (joshuafolkken/kit#9993),
	// each `<path>:<line> — <reason>`. Absent or empty, no lines.
	dismissed?: ReadonlyArray<string> | undefined
}

function dismissed_block(dismissed: ReadonlyArray<string> | undefined): Array<string> {
	if (dismissed === undefined || dismissed.length === 0) return []

	return [DISMISSED_HEADING, ...dismissed.map((line) => `    - ${line}`)]
}

function round_one_target(input: BriefInput): string {
	const { root } = input.checkout
	const previous = input.fix_round

	if (previous !== undefined) {
		const scope = round_two_scope(review_fix_round.snapshot(previous), input.tree, input.base)
		const paths = [...scope.target, ...scope.dropped]

		return scope.recorded_at === undefined
			? whole_change_target(root, input.base)
			: (review_fix_hunks.block(previous, paths, root) ?? whole_change_target(root, input.base))
	}

	if (input.resumed_from === undefined) return whole_change_target(root, input.base)

	const scope = round_two_scope(input.resumed_from, input.tree, input.base)

	return review_fix_hunks.resumed_block({
		recorded_at: scope.recorded_at,
		paths: format_paths(root, scope.target),
		reconciliation: reconciliation(root, input.base, scope),
		fallback: whole_change_target(root, input.base),
	})
}

function target_block(input: BriefInput): string {
	if (input.is_full_change) return whole_change_target(input.checkout.root, input.base)
	if (input.round < review_round.SECOND_ROUND) return round_one_target(input)

	const { root } = input.checkout
	const block = round_two_block(input.stamps.round_one, input.tree, root, input.base)

	return [block, ...high_fix_lines(root, input.high_cited)].join('\n')
}

// **Only beside a whole-change target**: each part is a path's diff against
// the base, so beside a narrowed round 2 or a resumed round 1 the list would hand the reviewer the
// code that narrowing exists to keep out of scope. Decided by the target actually printed, not by
// the round: every round that cannot narrow widens through `whole_change_target`, and that round
// needs the parts as much as a first one does.
function diff_block(input: BriefInput, target: string): ReadonlyArray<string> {
	if (
		!target.includes(whole_change_target(input.checkout.root, input.base)) ||
		input.diff === undefined
	) {
		return []
	}

	return ['', review_diff_parts.reading_block(input.diff.parts, input.diff.cap)]
}

// Beside a whole-change target only, for the reason `diff_block` gives: a narrowed round keeps the
// rest of the change, and so its readers, out of scope.
function readers_block(input: BriefInput, target: string): ReadonlyArray<string> {
	if (!target.includes(whole_change_target(input.checkout.root, input.base))) return []

	return review_untouched_readers.brief_block(input.readers)
}

// The level alone on the first line, because the level-only mode's contract — a caller reading the
// answer with `$(...)` — is the one thing a brief must not break.
function interaction_block(targets: ReadonlyArray<string> | undefined): ReadonlyArray<string> {
	return targets === undefined ? [] : ['', review_interaction.brief_block(targets)]
}

function compose(input: BriefInput): string {
	const profile = input.profile ?? agent_profile_schema.DEFAULT_PROFILES.reviewer
	const target = target_block(input)

	return [
		input.level,
		'',
		`Agent profile: ${agent_profile_schema.describe(profile)}`,
		...(input.is_full_change ? [review_round.FINAL_LINE] : []),
		'',
		rubric_line(input.rubric_path),
		'',
		checkout_block(input.checkout, input.nonce),
		'',
		gate_line(input.stamps, input.tree, input.base),
		TEST_COMMAND_LINE,
		PROSE_STALE_LINE,
		...dismissed_block(input.dismissed),
		'',
		target,
		...diff_block(input, target),
		...readers_block(input, target),
		...removed_tests.brief_block(input.removed_tests),
		...interaction_block(input.interaction),
	].join('\n')
}

const review_brief = {
	attest_line,
	BASE_MOVED_PREFIX,
	carried_line,
	checkout_warning,
	compose,
	dropped_line,
	EMPTY_DELTA_LINE,
	gate_line,
	RESUMED_HEADING: review_fix_hunks.RESUMED_HEADING,
	matching_stamp,
	no_snapshot_line,
	NOTHING_LEFT_LINE,
	PROSE_STALE_LINE,
	rubric_line,
	RUBRIC_RELATIVE_PATH,
	ROUND_TWO_HEADING,
	ROUND_TWO_QUESTION,
	round_two_block,
	round_two_scope,
	SECOND_ROUND: review_round.SECOND_ROUND,
	TEST_COMMAND_LINE,
	whole_change_target,
}

export type { BriefStamps }
export { review_brief }
