import { git_common_directory } from '#scripts/git/git-common-directory'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { file_map_stamp, type FileMapStamp } from '#scripts/josh/file-map-stamp'
import { stamp_file } from '#scripts/josh/stamp-file'
import { json_value } from '#scripts/lib/json-value'
import { review_stamps } from '#scripts/review/review-stamps'
import { z } from 'zod'
import { check_reuse, type CheckRecords } from './check-reuse'
import type { GateTree } from './gate-tree'
import { tree_verdict } from './tree-verdict'
import { verification_inputs } from './verification-inputs'

// **A green gate taken in one work tree answers for another holding the same content.** The gate's own
// record is per checkout (`stamp_file.stamp_path` keys on the checkout's path), so a lane that merged
// a tree another work tree had already gated ran the whole gate again on identical bytes. What the
// record says — the changed files' digests, the merge base and the checks' inputs fingerprint — names
// no path, so it is kept once more under that content's hash (`tree_verdict.tree_hash`), in the name
// space of the repository's common git directory every work tree shares.
//
// **The key is a name, never a proof**: a reader compares the record's own files, base and inputs
// against its tree, so a record copied under another key misses. A match is adopted — the local gate
// record and each check's record are written for this tree, as the wip-verdict carry writes them
// (`wip-verdict-carry.ts`) — and every reader of those records answers as before. The file sits in the
// stamp temp directory beside every other record, read and written through `stamp-file.ts`'s owner
// and symlink defenses.

const SHARED_PREFIX = 'josh-gate-shared-'

const record_schema = z.object({
	files: z.record(z.string(), z.string()),
	base: z.string(),
	inputs: z.string(),
	taken_at: z.string(),
	checks: z.array(z.string()),
})

type SharedRecord = z.infer<typeof record_schema>

// Where the record for `tree` lives, or `undefined` outside a git repository.
type Locate = (tree: GateTree) => string | undefined

// Where an adopted record is written: the local gate record (`undefined` is its default path) and each
// check's record. Parameters so a suite never writes over the live checkout's records.
interface AdoptTargets {
	locate: Locate
	gate?: string | undefined
	records?: CheckRecords | undefined
}

function default_locate(tree: GateTree): string | undefined {
	const repository = git_common_directory.repository(PROJECT_ROOT)

	if (repository === undefined) return undefined

	return stamp_file.stamp_path(`${SHARED_PREFIX}${tree_verdict.tree_hash(tree)}-`, repository)
}

const DEFAULT_TARGETS: AdoptTargets = { locate: default_locate }

function gate_inputs(): string {
	return verification_inputs.fingerprint(verification_inputs.DECLARED_LABELS)
}

// No base or no changed file describes no tree to key on (`gate-skip.ts`).
function names_tree(tree: GateTree): boolean {
	return tree.base !== undefined && Object.keys(tree.files).length > 0
}

function describes(record: SharedRecord, tree: GateTree): boolean {
	if (record.base !== tree.base || record.inputs !== gate_inputs()) return false

	return file_map_stamp.changed_since(record, tree.files).length === 0
}

function read_record(source: string | undefined): SharedRecord | undefined {
	const raw = source === undefined ? undefined : stamp_file.read_stamp_text(source)

	return raw === undefined ? undefined : json_value.parse_with(raw, record_schema)
}

function read_matching(tree: GateTree, locate: Locate): SharedRecord | undefined {
	const record = read_record(names_tree(tree) ? locate(tree) : undefined)

	return record !== undefined && describes(record, tree) ? record : undefined
}

// Kept by the green gate that wrote its local record, with the checks that passed silently on it.
function write(
	tree: GateTree,
	checks: ReadonlyArray<string>,
	locate: Locate = default_locate,
): void {
	const target = names_tree(tree) ? locate(tree) : undefined

	if (target === undefined) return

	const taken_at = new Date().toISOString()

	stamp_file.replace_stamp(target, { ...tree, inputs: gate_inputs(), taken_at, checks })
}

function adopt_record(tree: GateTree, targets: AdoptTargets): FileMapStamp | undefined {
	const record = read_matching(tree, targets.locate)

	if (record === undefined) return undefined

	review_stamps.gate_stamp.write(tree.files, { target: targets.gate, base: tree.base })
	check_reuse.write_green_labels(record.checks, tree, targets.records)

	return {
		taken_at: record.taken_at,
		files: record.files,
		base: record.base,
		inputs: record.inputs,
	}
}

// The stamp a matching shared record vouches for, after writing it into this checkout's records; or
// `undefined`. A failed read or write is no adoption — the gate runs its checks, the safe direction.
function adopt(tree: GateTree, targets: AdoptTargets = DEFAULT_TARGETS): FileMapStamp | undefined {
	try {
		return adopt_record(tree, targets)
	} catch {
		return undefined
	}
}

const shared_gate_record = { adopt, write }

export { shared_gate_record }
