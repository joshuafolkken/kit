import { changed_paths_sync } from '#scripts/git/changed-paths-sync'
import { hook_decision, type GuardRun, type WarnRecord } from '#scripts/josh/hook-decision'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { delegation_policy } from './delegation-policy'
import { investigation_reads, type ReadTally } from './investigation-reads'

// The investigation guard's pre-refusal warning: the run cannot see how many files it has read and
// not edited, or how many search turns it has run, since its last delegated unit. The call that
// brings either count one short of the refusal names it. Every count and threshold test is
// `investigation-reads.ts`'s own, so the warning lands exactly one call before the refusal would.

interface CountPair {
	files: number
	searches: number
}

// The frame the refusal counts in: the whole accumulation while the refusal is armed, else only what
// entered after the refusal — `is_rearmed`'s two branches.
function frame_counts(tally: ReadTally, refused_at_ms: number): CountPair {
	if (
		refused_at_ms === hook_decision.NEVER_MS ||
		investigation_reads.has_cleared_the_disarm(tally, refused_at_ms)
	) {
		return { files: tally.pending.length, searches: tally.searches }
	}

	return { files: tally.pending_since, searches: tally.searches_since }
}

// How many files the call adds to the count — none for a re-read or an edited file.
function added_files(tally: ReadTally, call: GuardedCall): number {
	const projected = investigation_reads.projected_count(
		tally.pending,
		call,
		tally.edited,
		tally.root,
	)

	return projected - tally.pending.length
}

// The remedy is the refusal's own route — its agent and its pointer — named, never restated.
function warning_line(count: string, next: string): string {
	return `💡 investigation: ${count} since the last delegated unit; the next ${next} is refused. Delegate the reading now to the \`${investigation_reads.INVESTIGATOR_AGENT}\` agent. ${investigation_reads.DELEGATION_POINTER}`
}

function search_warning(count: number): string | undefined {
	const after = count + 1
	const is_boundary =
		!investigation_reads.is_at_search_threshold(count) &&
		investigation_reads.is_at_search_threshold(after)

	if (!is_boundary) return undefined

	const threshold = String(delegation_policy.INVESTIGATION_SEARCH_TURN_THRESHOLD)

	return warning_line(`search turn ${String(after)} of ${threshold}`, 'search turn')
}

function file_warning(count: number, added: number): string | undefined {
	const after = count + added
	const is_boundary =
		added > 0 &&
		!investigation_reads.is_at_threshold(count) &&
		investigation_reads.is_at_threshold(after)

	if (!is_boundary) return undefined

	const threshold = String(delegation_policy.INVESTIGATION_FILE_THRESHOLD)

	return warning_line(`file ${String(after)} of ${threshold} read and not edited`, 'new file read')
}

// What one look at the transcript needs: the tail, the call, the refusal's instant and the checkout.
interface Look {
	tail: string
	call: GuardedCall
	refused_at_ms: number
	root: string
}

function warning_of(look: Look, branch_files: ReadonlyArray<string>): string | undefined {
	const { tail, call, refused_at_ms, root } = look
	const tally = investigation_reads.tally_of(tail, refused_at_ms, branch_files, root)
	const counts = frame_counts(tally, refused_at_ms)

	if (investigation_reads.is_search_call(call, root)) return search_warning(counts.searches)

	return file_warning(counts.files, added_files(tally, call))
}

// The branch diff is a git read, asked only where the transcript alone says the call warns — the
// order `is_blocking_past_branch` takes, since more edited files can only lower the counts.
function text(
	tail: string,
	call: GuardedCall,
	run: GuardRun,
	record: WarnRecord,
): string | undefined {
	const root = run.context.cwd
	const look = { tail, call, refused_at_ms: record.refused_at_ms, root }

	if (!investigation_reads.is_refusable_call(call, root) || investigation_reads.is_unit_run(run)) {
		return undefined
	}

	if (warning_of(look, []) === undefined) return undefined

	return warning_of(look, changed_paths_sync.read_changed_paths(root))
}

// Apart from the refusal's record, so a warning never moves it.
const STAMP_PREFIX = 'josh-investigation-guard-warn-'

const investigation_warning = { STAMP_PREFIX, text }

export { investigation_warning }
