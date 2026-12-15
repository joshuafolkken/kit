import { file_map_stamp, type FileMapStamp } from '#scripts/josh/file-map-stamp'
import { review_brief } from '#scripts/review/review-brief'
import { review_stamps } from '#scripts/review/review-stamps'
import { shared_gate_record } from './shared-gate-record'

// Reuse a verified answer for the same tree to avoid repeating the gate's work.
//
// `record_green_gate` writes the digest of every changed file the four checks were green on, and
// `josh review:brief` reads it back to print `Already verified`. The gate reads it too, so a second
// run over an unedited tree does not start four processes to reach a conclusion already on disk.
// **This is reuse of a result, not a check
// dropped**: the bytes the skip answers for are the bytes the record was written from, compared one
// by one.
//
// **The tree comparison is `review_brief.matching_stamp`, not a second copy of it.** "There is a
// record and nothing it covers has moved" is one question with one answer, and a gate that decided it
// differently from the brief printed beside it would be two commands disagreeing about the same tree.
//
// **A file map does not describe a tree on its own, because it is a diff.** It lists what differs
// from the commit the branch was cut from — its merge base with the default branch — so everything the record says stays true while that base moves underneath
// it. Two shapes of that, one obvious and one not:
//
// - Straight after `git switch main && git pull` the map is **empty**, and an empty map compares
//   equal to any other empty map however many commits the pull brought in. `epicrun` runs exactly
//   that pair of commands between children.
// - Fetch an advanced default branch and rebase a feature branch onto it, and the map can come back
//   **byte-identical** — the same files still differ by the same digests — over a working tree whose
//   every other file has been replaced by code no check has read. The rebase moves `HEAD`, so it
//   moves the merge base with it, and the base check still catches this.
//
// **What no longer refuses a reuse is another lane merging into the shared default branch**.
// In a linked work tree the default branch's ref is shared, but the merge
// base is a commit: an advance this branch is an ancestor of does not move it, and nothing this
// checkout's four checks read has changed — so refusing there would have discarded a record that
// still describes the tree exactly.
//
// So the record pins the commit the map was taken against, and both halves have to match. The empty
// map is refused on top of that rather than left to the base check, because a skip there buys nothing
// worth the argument: a tree with no changed file is not where a run spends its gate time.
//
// Two refusals need no code here. A gate that went red writes no record at all, so the re-verification
// after a fix finds nothing to reuse; and the join before the commit follows a
// `josh bump`, which edits `package.json` into the map.
//
// **What is reused is a silent green run.** `record_green_gate` withholds the record from a run that
// printed anything — a skip notice, or a check that passed with warnings — because the skip prints no
// check bodies at all, and a record taken from such a run would make those lines disappear from every
// later run over the same tree.

// The escape hatch, for the times a person knows something outside the tree moved — a `pnpm install`,
// a toolchain change, a cache thrown away. It lives beside the decision it overrides rather than with
// the gate's other flag, so removing the skip would take its flag with it.
const FORCE_FLAG = '--force'

// The stamp rather than a boolean, for the same reason `review_brief.matching_stamp` hands one back:
// the caller prints `taken_at`, and a record that does not describe this tree has no timestamp worth
// printing. The source is a parameter so a test can plant a record without overwriting the one a real
// run relies on — `josh gate` and `josh review:brief` share one path by design.
//
// A `base` that could not be read is `undefined`, and an older record carries none: both compare
// unequal to anything, so the gate runs its checks. No base means no reuse, never reuse without one.
//
// **A refusal carries its reason**: a pre-push hook that fell back to the
// whole unit suite said nothing about why, so a merge base moved by ship's main sync and a lock file
// rewritten by the hook's own install each cost minutes before anyone could tell them apart.
//
// `is_shared` marks a stamp adopted from another work tree's green gate (`shared-gate-record.ts`):
// its `taken_at` is that gate's, while the local record it wrote carries the import time.
interface ReusedGate {
	stamp: FileMapStamp
	is_shared?: true
}

type GateReuse = ReusedGate | { miss: string }

const NO_BASE = 'the merge base could not be read'
const NO_CHANGE = 'no file differs from the merge base'

// The fingerprint of every declared check's tools and environment (`verification-inputs.ts`).
const INPUTS_MOVED = 'a checked tool or environment variable changed since the green gate'
const BASE_MOVED = 'the merge base moved since the green gate'

function base_moved(recorded: string | undefined, base: string): string {
	return `${BASE_MOVED} (${recorded ?? 'none'} → ${base})`
}

function stamp_miss(stamp: FileMapStamp, base: string): string | undefined {
	if (stamp.base !== base) return base_moved(stamp.base, base)

	return review_stamps.gate_stamp.describes_inputs(stamp) ? undefined : INPUTS_MOVED
}

const NO_MATCHING_RECORD = 'no green gate record matches the changed files'

// The two refusals `josh gate` makes on top of the record's own (joshuafolkken/kit#8285): `--force`,
// and a whole-tree run whose whole-tree checks hold no green record of their own (`whole-tree-reuse.ts`).
const FORCED_MISS = `${FORCE_FLAG} was given`
const WHOLE_TREE_MISS = 'the whole-tree checks have no green record for this tree'

// joshuafolkken/kit#5214: a record that exists but covers other files is told apart from no record
// at all, with the sizes of the two maps, so a log shows how far the tree had moved past it.
function record_miss(recorded: FileMapStamp | undefined, tree: Record<string, string>): string {
	if (recorded === undefined) return NO_MATCHING_RECORD

	const changed = String(Object.keys(tree).length)
	const covered = String(Object.keys(recorded.files).length)
	const differing = String(file_map_stamp.changed_since(recorded, tree).length)

	return `${NO_MATCHING_RECORD} (${changed} changed, record covers ${covered}, ${differing} differ)`
}

function local_reuse(tree: Record<string, string>, base: string, source?: string): GateReuse {
	const recorded = review_stamps.gate_stamp.read(source)
	const stamp = review_brief.matching_stamp(recorded, tree)

	if (stamp === undefined) return { miss: record_miss(recorded, tree) }

	const miss = stamp_miss(stamp, base)

	return miss === undefined ? { stamp } : { miss }
}

// A local miss falls back to a green gate another work tree took on the same content
// (`shared-gate-record.ts`), adopted into this checkout's records. A planted `source` is a suite's
// record, never the live one, so it neither reads nor writes the shared record.
function reuse_or_shared(tree: Record<string, string>, base: string, source?: string): GateReuse {
	const reuse = local_reuse(tree, base, source)

	if (source !== undefined || 'stamp' in reuse) return reuse

	const stamp = shared_gate_record.adopt({ files: tree, base })

	return stamp === undefined ? reuse : { stamp, is_shared: true }
}

function gate_reuse(
	tree: Record<string, string>,
	base: string | undefined,
	source?: string,
): GateReuse {
	if (base === undefined) return { miss: NO_BASE }
	if (Object.keys(tree).length === 0) return { miss: NO_CHANGE }

	return reuse_or_shared(tree, base, source)
}

// joshuafolkken/kit#5234: the kind of a miss, read off the sentence `gate_reuse` wrote, so a ledger
// counts the reasons without a second wording of them. A record that covers other files is checked
// before no record at all, since its sentence starts with the other's. A miss no prefix names is
// `other`; a hook's own refusals are told apart first, by `hook_gate_reuse.miss_kind`.
const MISS_KINDS: ReadonlyArray<readonly [string, string]> = [
	[NO_BASE, 'no-base'],
	[NO_CHANGE, 'no-change'],
	[`${NO_MATCHING_RECORD} (`, 'record-differs'],
	[NO_MATCHING_RECORD, 'no-record'],
	[BASE_MOVED, 'base-moved'],
	[INPUTS_MOVED, 'inputs-moved'],
	[FORCED_MISS, 'forced'],
	[WHOLE_TREE_MISS, 'whole-tree-unrecorded'],
]

const OTHER_MISS = 'other'

function miss_kind(miss: string): string {
	return MISS_KINDS.find(([prefix]) => miss.startsWith(prefix))?.[1] ?? OTHER_MISS
}

function stamp_of(reuse: GateReuse): FileMapStamp | undefined {
	return 'stamp' in reuse ? reuse.stamp : undefined
}

function reusable_green_gate(
	tree: Record<string, string>,
	base: string | undefined,
	source?: string,
): FileMapStamp | undefined {
	return stamp_of(gate_reuse(tree, base, source))
}

// **The sentence claims the result, and never merely the omission.** "verification skipped" on its
// own reads as `Not verified` — the one thing this output must not be mistaken for, since the run
// goes on to a commit on the strength of it. So the line says what passed, on which tree and when,
// and names the flag or the variable that runs the checks anyway.
//
// **One sentence, every reader of the record**. The gate says it, the
// pre-push hook says it and the pre-commit hook says it, and three copies of a claim this load-bearing
// would not have stayed the same sentence — the clone `CLAUDE.md` prohibits. What differs between them
// is four fragments and nothing else, so those are the parameters and the shape is not.
interface ReuseNotice {
	// The noun phrase that `passed on it` is said of — `the unit tests`, `the type check`.
	subject: string
	// What the git operation about to happen carries, where the reader has a narrower condition than
	// the gate's own. Empty for the gate, which speaks about the working tree it just read.
	carried_clause: string
	taken_at: string
	// How a person runs the checks anyway: a flag where they type the command, a variable where the
	// command line belongs to `lefthook/base.yml`.
	force_hint: string
	// What that hint re-runs, so the last clause reads as English in each caller — `the four checks`,
	// `them`, `it`.
	rerun_object: string
}

function format_reuse_notice(notice: ReuseNotice): string {
	return (
		`✔ this tree is already green — ${notice.subject} passed on it at ${notice.taken_at} ` +
		`(\`pnpm josh gate\`)${notice.carried_clause}.\n` +
		`  Reusing that result; nothing was re-run. \`${notice.force_hint}\` runs ${notice.rerun_object} anyway.`
	)
}

const SHARED_CLAUSE = ' in another work tree holding the same content'

function format_skip({ stamp, is_shared }: ReusedGate): string {
	return format_reuse_notice({
		subject: 'lint, the type check, the spell check and the unit tests all',
		carried_clause: is_shared === true ? SHARED_CLAUSE : '',
		taken_at: stamp.taken_at,
		force_hint: `pnpm josh gate ${FORCE_FLAG}`,
		rerun_object: 'the four checks',
	})
}

const gate_skip = {
	FORCE_FLAG,
	FORCED_MISS,
	WHOLE_TREE_MISS,
	format_reuse_notice,
	format_skip,
	gate_reuse,
	miss_kind,
	reusable_green_gate,
	stamp_of,
}

export type { GateReuse, ReusedGate, ReuseNotice }

export { gate_skip }
