import { agent_profile_schema } from '#scripts/agent/agent-profile-schema'
import { backlog_budget } from '#scripts/backlog/backlog-budget'
import { git_command } from '#scripts/git/git-command'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { stamp_file } from '#scripts/josh/stamp-file'
import { stamp_record, type StampRecordSpec } from '#scripts/josh/stamp-record'
import { lane_child_invocation } from '#scripts/lane/lane-child-invocation'
import { json_value } from '#scripts/lib/json-value'
import { run_hold, type RunHold, type SessionOwner } from '#scripts/run/hold/run-hold'
import { z } from 'zod'
import { run_cut_adoption } from './run-cut-adoption'
import { run_cut_digest, type SessionDigest } from './run-cut-digest'
import { run_cut_handoff, type Handoff } from './run-cut-handoff'

// A lane child is a detached `fullrun #<N>` process, and the thinking it accumulates while
// implementing rides on every later API call in the same session. This record lets that child **end
// its process before the gate** and have a fresh one resume from the gate onward, so the accumulated
// thinking is dropped rather than carried. The conversation is not persisted — a compaction does not
// reduce billing — so the fresh session reads the plan and the recorded decisions back off GitHub and
// finds the implementation still sitting in the lane's own working tree.
//
// **The unit is the working tree, exactly as `run-hold.ts` keys itself** — one branch and one
// uncommitted diff, a single lane — so the key is the work tree's own git directory (index 0), reused
// from `run-hold.ts` rather than re-derived. The two records sit side by side: `run-hold` guards the
// tree, and this one carries a single child's pre-gate resume point across the process boundary.
//
// **The working tree is not in the record, because it never left the disk.** Ending the process does
// not touch the lane directory: the branch and the uncommitted implementation are still there when
// the fresh process starts in the same directory. The record carries only what a fresh process cannot
// recover on its own — which issue, which branch, and that a declared cut (not a crash) put it here —
// and the resume *verifies* the tree against it rather than restoring it.
//
// Adoption spends the handoff and records its session. Only that session may replace an adopted
// pre-gate cut with an implementation cut after returning to review fixes.

const CUT_PREFIX = 'josh-run-cut-'
// **The two phase names are `agent-profile-schema.ts`'s**: a lane child resumes into a phase, and
// `agent-role-profile.ts` resolves the effort the resumed child runs at from the same name. Reading
// them from `agent-profile-schema.ts` rather than restating the literals here is what keeps the phase
// a cut records and the phase the effort table is keyed on from drifting. `PRE_GATE_PHASE` is the boundary before the gate;
// `IMPLEMENTATION_PHASE` drops the thinking accumulated *during* implementation and resumes back into
// implementation (`resumes_into_implementation`); only the pre-gate cut resumes into the gate.
const { PRE_GATE_PHASE, IMPLEMENTATION_PHASE } = agent_profile_schema
// **The bound is `backlog-budget.ts`'s idle wait, imported rather than restated**, so the eight hours
// stay written once. A resume is expected within seconds of the cut, so this age is only a backstop
// against a fresh process that never started; an expired record is cleared and replaced by the next
// cut rather than blocking it.
const CUT_MAX_AGE_MS = backlog_budget.DEFAULT_IDLE_MS
const CUT_MAX_AGE_HOURS = backlog_budget.IDLE_WAIT_HOURS

const END_COMMAND = 'pnpm josh run:cut --end'
const READ_COMMAND = 'pnpm josh run:cut --json'

// The mechanical bound on the hand-off record's serialized size. The cut is only worth its resume
// while the record a fresh process reads back stays small — a record that grew to carry the
// conversation would defeat the whole point, re-establishing at the resume the context the cut
// dropped. The scalar fields are each tiny (an issue number, a branch name, a phase, an ISO timestamp,
// a flag); the `handoff` carries the user's instruction and a curated list of what is done, left and untouched — the
// irreducible intent, not the conversation, so it stays a few short lines. The cap is set to hold that
// and refuse a field that ever grew unbounded at the write rather than carrying it. `begin_cut`
// enforces it.
const MAX_HANDOFF_BYTES = 8192

interface RunCut {
	// The identity of the run this cut belongs to — `fullrun #<N>`, built through
	// `lane_child_invocation.child_invocation` so it is single-sourced with the dispatch that first launched the
	// child. **It is the resume-matching key, not the relaunch prompt**: the
	// relaunch gives the fresh process `lane_child_invocation.resume_invocation` instead, while
	// `is_declared_cut` / `is_adopted_cut` still compare this field against `invocation_for(issue)` to
	// confirm the record belongs to the resuming issue.
	invocation: string
	issue: string
	// The branch the implementation sits on. The resume refuses to continue on any other branch, so a
	// fresh process that started in the wrong tree is caught rather than gating someone else's work.
	branch: string
	// Where in the run the cut happened — `PRE_GATE_PHASE` or `IMPLEMENTATION_PHASE`.
	phase: string
	cut_at: string
	// Set by the cut, and spent by the adoption. A crash never sets it, which is what makes a declared
	// cut the only state that resumes, and spending it is what makes a resume unique.
	is_handed_off?: boolean | undefined
	adopted_session?: string | undefined
	// The hold's owner when the cut was taken, not always the session that took it: a second session of
	// the issue leaves a live hold as it is. The successor may take the hold from it (`run-hold-owner.ts`).
	cut_owner?: SessionOwner | undefined
	// The instruction and work state the run was told to carry across the cut. Optional so a pre-gate
	// record of the scalar fields alone parses, while a resume into implementation refuses to continue without it (`classify_resume`
	// → `incomplete`), so a session is never silently continued lacking the instruction it needs.
	handoff?: Handoff | undefined
	// What the cut session read and decided, printed on the resume (joshuafolkken/kit#5040).
	digest?: SessionDigest | undefined
	// Set when `run:merge` found this cut still unadopted after every process of the lane had gone and
	// relaunched its successor itself. The fallback fires once per cut: a
	// successor that dies again before adopting is not relaunched a second time, so a lane that keeps
	// failing its resume is parked rather than relaunched forever.
	is_merge_relaunched?: boolean | undefined
}

// The current tree's state, read once and handed to the pure classifier.
interface CutState {
	branch: string
	is_dirty: boolean
	is_held: boolean
	// The issue a `fullrun` hold names, absent when the tree is not held by one.
	held_issue?: string | undefined
	// When the hold standing over the tree was taken — what keys a declined cut to the run it answered.
	hold_taken_at?: string | undefined
}

// The fields a cut is written from, bundled so `begin_cut` stays within the parameter limit. `phase`
// is which boundary the cut was taken at — `PRE_GATE_PHASE` or `IMPLEMENTATION_PHASE` — and it is what
// the resume reads to decide whether the fresh process continues to the gate or back into
// implementation.
interface CutSpec {
	issue: string
	branch: string
	phase: string
	// The instruction and work state to carry, absent for a pre-gate cut that resumes into the gate
	// rather than into implementation.
	handoff?: Handoff | undefined
	// What the cut session read and decided, derived from its transcript (`run-cut-digest.ts`).
	digest?: SessionDigest | undefined
	cut_owner?: SessionOwner | undefined
}

// What the resume classifier is asked about, gathered from the fresh process's own git state so the
// record can be checked against reality rather than trusted.
interface CutResumeRequest {
	issue: string
	current_branch: string
	is_dirty: boolean
	is_held: boolean
}

// **`resume` carries the run on; `stale` stops it; `handed-off` says a successor already took it.** A
// resume failure — wrong branch, a clean tree, an expired record, no declared cut, or a tree no longer
// under its hold — is `stale`. A record a successor has already adopted — `is_handed_off` spent back to
// `false` — is `handed-off`, so a process woken after its own cut is told to stop rather than sent to
// investigate a tree that is not wrong. A record that matches the tree but resumes into implementation
// without an instruction is `incomplete` — the run is not silently continued lacking what it was told
// to do.
type CutResume = 'resume' | 'stale' | 'handed-off' | 'incomplete'

type CutRead =
	| { kind: 'none' }
	| { kind: 'carried'; cut: RunCut }
	| { kind: 'expired'; cut: RunCut }
	| { kind: 'unreadable' }

const run_cut_schema = z.object({
	invocation: z.string(),
	issue: z.string(),
	branch: z.string(),
	phase: z.string(),
	cut_at: z.string(),
	is_handed_off: z.boolean().optional(),
	adopted_session: z.string().optional(),
	cut_owner: z
		.object({ owner_pid: z.number().optional(), owner_start: z.string().optional() })
		.optional(),
	handoff: run_cut_handoff.handoff_schema.optional(),
	digest: run_cut_digest.session_digest_schema.optional(),
	is_merge_relaunched: z.boolean().optional(),
})

function cut_path(git_directory: string): string {
	return stamp_file.stamp_path(CUT_PREFIX, git_directory)
}

// The work tree's own git directory (index 0), reused from `run-hold.ts` so a cut and the hold it
// resumes under key to exactly the same tree — never a second copy of the index-0 derivation.
const { worktree_directory } = run_hold

// `fullrun #<N>`, validated and formatted once in `lane_child_invocation` so the record and
// the dispatch cannot disagree about what a lane child is.
function invocation_for(issue: string): string {
	return lane_child_invocation.child_invocation(issue)
}

function parse_cut(raw: string): RunCut | undefined {
	return json_value.parse_with(raw, run_cut_schema)
}

function cut_at_of(cut: RunCut): string {
	return cut.cut_at
}

// The expiry and the classification are `stamp-record.ts`'s, shared with `run-carry.ts` and
// `run-hold.ts`; what a `cut_at` that is not a date means is decided there.
const CUT_SPEC: StampRecordSpec<RunCut> = {
	parse: parse_cut,
	timestamp_of: cut_at_of,
	max_age_ms: CUT_MAX_AGE_MS,
}

function is_expired(cut: RunCut, now: Date): boolean {
	return stamp_record.is_older_than(cut_at_of(cut), CUT_MAX_AGE_MS, now)
}

function classify(raw: string | undefined, now: Date): CutRead {
	const read = stamp_record.classify(raw, CUT_SPEC, now)

	if (!('record' in read)) return read

	return { kind: read.kind, cut: read.record }
}

function read_cut(target: string, now: Date = new Date()): CutRead {
	return classify(stamp_file.read_stamp_text(target), now)
}

// **The same read as `read_cut(cut_path(await worktree_directory()))`, taken synchronously**.
// The pre-gate cut is enforced from a `PreToolUse` guard, and a guard
// answers synchronously or not at all — so the one git call the path derivation needs is
// `git_common_directory.own()`, the synchronous twin of the asynchronous reader, rather than a second
// spelling of it. Everything after the path is already shared: `cut_path` keys the record and
// `classify` parses and expires it.
//
// **A fault reads as "no cut was taken", and that direction is deliberate rather than fail-open.** A
// checkout git cannot describe, a record that will not parse and an expired one all come back
// `undefined`, which the pre-gate guard treats as uncut — so it speaks rather than staying silent.
// The alternative errs the other way: a read fault would be taken for "already cut" and the guard
// would go quiet on exactly the run it exists for. The cost of this direction is one refusal a lane
// can answer by reissuing, since that row is delivered once per run.
//
// The work tree's own git directory (index 0), the same read `git_directories` makes asynchronously —
// the record and the pre-gate guard both key on it. A guard passes its call's cwd.
function worktree_git_directory_sync(cwd?: string): string | undefined {
	return git_common_directory.own(cwd)
}

// **The directory is injectable so a test never has to write to the live record.** Keyed to the work
// tree, that record is the one a resumed lane child depends on, and a suite that wrote to it would
// erase the very state the guard reads — the unit suite runs inside `pnpm josh gate`, which is the
// call the guard is standing in front of.
function carried_cut_sync(
	now: Date = new Date(),
	directory: string | undefined = worktree_git_directory_sync(),
): RunCut | undefined {
	if (directory === undefined) return undefined

	const read = read_cut(cut_path(directory), now)

	return read.kind === 'carried' ? read.cut : undefined
}

// A lane's carried cut, read from outside the lane. The record is keyed to the
// lane's own git directory, so the parent — standing in the main checkout — resolves that directory
// from the lane's path rather than its own, and gets the record path back to mark it.
function lane_cut_sync(lane_directory: string): { target: string; cut: RunCut } | undefined {
	const directory = git_common_directory.own(lane_directory)

	if (directory === undefined) return undefined

	const cut = carried_cut_sync(new Date(), directory)

	return cut === undefined ? undefined : { target: cut_path(directory), cut }
}

function fresh_cut(spec: CutSpec, now: Date): RunCut {
	return {
		invocation: invocation_for(spec.issue),
		issue: spec.issue,
		branch: spec.branch,
		phase: spec.phase,
		cut_at: now.toISOString(),
		is_handed_off: true,
		cut_owner: spec.cut_owner,
		handoff: spec.handoff,
		digest: spec.digest,
	}
}

// **The implementation cut resumes back into implementation; the pre-gate cut resumes into the gate**.
// The resume shape — the `resume-impl` verdict and the record cleared on
// adoption — is named once here rather than spelled as a phase comparison at each call site.
function resumes_into_implementation(phase: string): boolean {
	return phase === IMPLEMENTATION_PHASE
}

// Whether a record serializes within the hand-off bound. The record a fresh process reads back must
// stay small, or the resume re-establishes the very context the cut dropped.
function within_handoff_bound(cut: RunCut): boolean {
	return Buffer.byteLength(JSON.stringify(cut), 'utf8') <= MAX_HANDOFF_BYTES
}

// Whether the record a spec would write fits the bound. `load_handoff` bounds the handoff alone, but the
// record also carries the scalar fields, so a handoff just under the cap can still overflow once
// assembled — the caller checks this before `begin_cut` so that case reports `bad-handoff` rather than
// the exclusive-create's `busy`.
function record_within_bound(spec: CutSpec, now: Date = new Date()): boolean {
	return within_handoff_bound(fresh_cut(spec, now))
}

// An implementation cut carries what the session read and decided (`run-cut-digest.ts`); a digest the
// bound cannot hold is dropped, so a cut is never refused for it, and a pre-gate cut never derives one.
function with_digest(spec: CutSpec, digest_of: () => SessionDigest | undefined): CutSpec {
	if (spec.handoff === undefined) return spec

	const digested = { ...spec, digest: digest_of() }

	return record_within_bound(digested) ? digested : spec
}

// The CLI holds its per-tree lock over the read and replacement. Only the pre-gate adopter may
// replace its spent record; the atomic replacement keeps outside readers from seeing an empty slot.
function replace_adopted(target: string, cut: RunCut): boolean {
	const previous = read_cut(target)

	if ('cut' in previous && run_cut_adoption.can_replace(previous.cut, cut)) {
		stamp_file.replace_stamp(target, cut)

		return true
	}

	return false
}

// New cuts create exclusively. An adopted pre-gate cut may become an implementation cut belonging
// to the same session; every other existing record stays untouched.
function begin_cut(target: string, spec: CutSpec, now: Date = new Date()): RunCut | undefined {
	const cut = fresh_cut(spec, now)

	if (!within_handoff_bound(cut)) return undefined
	if (replace_adopted(target, cut)) return cut

	return stamp_file.create_stamp(target, cut) ? cut : undefined
}

// A declared cut for exactly this invocation. A crash leaves `is_handed_off` unset, so it never
// matches; a record left by another issue's run names a different invocation; and a spent hand-off —
// the mark an adoption already took — is no longer a declared cut, which is what stops a second
// resume.
function is_declared_cut(cut: RunCut, issue: string): boolean {
	return cut.is_handed_off === true && cut.invocation === invocation_for(issue)
}

// The tree the fresh process is standing in matches the one the cut recorded: same branch, same
// issue, the implementation still uncommitted, and still under the hold the cutting run held. A clean
// tree means the work is gone; a tree with no hold is not the one the cut was taken in.
function matches_state(cut: RunCut, request: CutResumeRequest): boolean {
	return (
		cut.branch === request.current_branch &&
		cut.issue === request.issue &&
		request.is_dirty &&
		request.is_held
	)
}

// A record a successor already adopted — the hand-off spent back to `false` for this issue's
// invocation. It is told apart from a crash record (`is_handed_off` never set) so a process woken after
// its own cut learns the run was carried on rather than being sent to investigate.
function is_adopted_cut(cut: RunCut, issue: string): boolean {
	return cut.is_handed_off === false && cut.invocation === invocation_for(issue)
}

// A cut that resumes into implementation must carry the instruction; a pre-gate cut resumes into the
// gate and needs none, so it always passes. It reads a spec as well as a record, so `run:cut` refuses
// to write the cut its resume would refuse with the same predicate the resume answers `incomplete` on.
function has_required_handoff(cut: Pick<RunCut, 'phase' | 'handoff'>): boolean {
	return !resumes_into_implementation(cut.phase) || run_cut_handoff.is_complete_handoff(cut.handoff)
}

// Whether `run:merge` may relaunch the successor of a lane whose processes have all gone: a cut this issue declared and no successor adopted, carrying what its resume
// needs, and not relaunched by the fallback before. The tree itself is verified by the resume.
function is_relaunchable(cut: RunCut, issue: string): boolean {
	return (
		is_declared_cut(cut, issue) && has_required_handoff(cut) && cut.is_merge_relaunched !== true
	)
}

// Marks the fallback relaunch spent, with the same remove-then-exclusive-create `adopt_cut` uses. A
// later `run:merge` reads the mark and does not relaunch. It does not arbitrate two truly concurrent
// ones — both creates can succeed — so a stray session is refused by the carry ownership check
// `run:merge` asks first.
function mark_merge_relaunched(target: string, cut: RunCut): boolean {
	stamp_file.remove_stamp(target)

	return stamp_file.create_stamp(target, { ...cut, is_merge_relaunched: true })
}

// A resume requires a declared cut, a matching tree, and — for a resume into implementation — the
// instruction. Anything short of a match is `stale`, which stops the run rather than gating a
// half-written or foreign tree, or one no longer under its hold; a match that lacks the instruction is
// `incomplete`, so the run is not silently continued without what it was told to do. A record a
// successor already adopted is `handed-off` — a benign stop rather than a failure.
function classify_resume(cut: RunCut, request: CutResumeRequest): CutResume {
	if (is_adopted_cut(cut, request.issue)) return 'handed-off'

	if (!is_declared_cut(cut, request.issue) || !matches_state(cut, request)) return 'stale'

	return has_required_handoff(cut) ? 'resume' : 'incomplete'
}

// Taking the hand-off over spends it, so a second `--resume` reads `is_handed_off: false` and is
// refused `stale`. It removes and then creates exclusively, so two truly concurrent resumes cannot
// both win the create. The winner then takes the hold (`run-cut-resume.ts` → `take_hold`).
function adopt_cut(target: string, cut: RunCut): RunCut | undefined {
	const next: RunCut = { ...cut, is_handed_off: false, adopted_session: run_cut_adoption.session() }

	stamp_file.remove_stamp(target)

	return stamp_file.create_stamp(target, next) ? next : undefined
}

function end_cut(target: string): void {
	stamp_file.remove_stamp(target)
}

// The run hold still standing over this tree — present as `held` or as an aged-out `stale`, but
// present. A tree with no hold at all is not the one a cut was taken in, so the resume refuses it.
function hold_of(directory: string | undefined): RunHold | undefined {
	if (directory === undefined) return undefined

	const read = run_hold.read_hold(run_hold.hold_path(directory))

	return read.kind === 'held' || read.kind === 'stale' ? read.hold : undefined
}

// The issue a `fullrun` holds this tree for — what tells a `fullrun` held in its own checkout apart from
// a person's tree. A `halfrun` or an in-session `backlogrun` child holds it
// too, but its cut would be resumed as `fullrun #N`, so only a hold `run:entry` marked names an issue.
function fullrun_issue(hold: RunHold | undefined): string | undefined {
	return hold?.is_fullrun === true ? hold.issue : undefined
}

// The same read taken synchronously, for the `PreToolUse` implementation-cut guard.
function held_issue_sync(
	directory: string | undefined = worktree_git_directory_sync(),
): string | undefined {
	return fullrun_issue(hold_of(directory))
}

async function current_state(): Promise<CutState> {
	const branch = await git_command.branch()
	const is_dirty = await run_hold.is_tree_dirty()
	const hold = hold_of(await worktree_directory())

	return {
		branch,
		is_dirty,
		is_held: hold !== undefined,
		held_issue: fullrun_issue(hold),
		hold_taken_at: hold?.taken_at,
	}
}

function describe_cut(cut: RunCut): string {
	return `${cut.invocation} cut at ${cut.cut_at} on ${cut.branch} (${cut.phase})`
}

// With no owner recorded, a `busy` can only be the exclusive create losing: another process adopted
// this cut first. It is the double-launch signal a resume reports rather than a live-owner refusal.
function busy_message(cut: RunCut): string {
	return `Another process already resumed this cut — ${describe_cut(cut)}. Nothing was resumed here; a double launch was detected.`
}

// A successor already resumed this cut, so a process that reaches `--resume` after its own hand-off is
// told to stop quietly rather than to investigate a tree that is not wrong.
function handed_off_message(cut: RunCut): string {
	return `This cut was already adopted — ${describe_cut(cut)}. Nothing was resumed here; the record alone does not establish whether its owner is still running. After a trusted repair request on an open PR and confirmed owner exit, use \`pnpm josh run:add ${cut.issue} --retry\` in a live backlogrun, or \`pnpm josh run:entry ${cut.issue}\` in its lane. Active or unreadable owners remain protected.`
}

// The record does not match the tree the fresh process is in — wrong branch, a clean tree, an expired
// record, no declared cut, or a tree no longer under its hold. It is a resume failure, said as such
// rather than reported as a success, so the run stops instead of gating the wrong tree.
function stale_message(cut: RunCut): string {
	return `This cut does not match the current tree — ${describe_cut(cut)}. Resume failed; verify the branch and the uncommitted work, then clear it with \`${END_COMMAND}\` if the run is over.`
}

// The record matches the tree but resumes into implementation without an instruction, so the run would
// be continued blind to what it was told to do. It is reported as a failure rather than a success, so the fresh process recovers the instruction
// rather than restructuring a tree it does not understand.
function incomplete_message(cut: RunCut): string {
	return `This cut carries no instruction to resume on — ${describe_cut(cut)}. Resume was refused rather than continuing without it; recover the run's instruction and work state before implementing, and clear the record with \`${END_COMMAND}\` if the run is over.`
}

function unreadable_message(): string {
	return `A cut record is here but could not be read; clear it with \`${END_COMMAND}\` once you know no run is using it. Read it with \`${READ_COMMAND}\`.`
}

function unknown_message(): string {
	return 'This working tree’s git directory could not be read, so no cut record was acted on.'
}

const run_cut = {
	CUT_MAX_AGE_HOURS,
	CUT_MAX_AGE_MS,
	END_COMMAND,
	IMPLEMENTATION_PHASE,
	MAX_HANDOFF_BYTES,
	PRE_GATE_PHASE,
	adopt_cut,
	begin_cut,
	busy_message,
	carried_cut_sync,
	classify,
	classify_resume,
	current_state,
	with_digest,
	cut_path,
	describe_cut,
	end_cut,
	fresh_cut,
	fullrun_issue,
	handed_off_message,
	has_required_handoff,
	held_issue_sync,
	hold_of,
	incomplete_message,
	invocation_for,
	is_expired,
	is_relaunchable,
	lane_cut_sync,
	mark_merge_relaunched,
	read_cut,
	record_within_bound,
	resumes_into_implementation,
	stale_message,
	unknown_message,
	unreadable_message,
	within_handoff_bound,
	worktree_directory,
	worktree_git_directory_sync,
}

export type { CutResumeRequest, CutState, RunCut }
export { run_cut }
