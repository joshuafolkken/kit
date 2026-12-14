// joshuafolkken/kit#9302: a wip verdict measured across a `main` merge. The record's tree and the tree here
// differ only by what `main` brought in when every moved path is one `main` changed and none is one the
// branch changes. The branch's own diff is then the one the verdict read, so the gate re-runs only the
// checks whose inputs the merge touched, and the review stands unless the merge touched a reader of a
// name the branch edits. `wip:verdict --record` (joshuafolkken/kit#9695) applies the same judgement to the
// tree its last attested code brief read, so a review taken before a `main` merge stands across it.

import { check_inputs } from '#scripts/gate/check-inputs'
import type { GateTree } from '#scripts/gate/gate-tree'
import { moved_paths } from '#scripts/gate/moved-paths'
import { change_base } from '#scripts/git/change-base'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import type { FileMapStamp } from '#scripts/josh/file-map-stamp'
import { review_untouched_readers } from '#scripts/review/review-untouched-readers'
import { wip_verdict_record, type VerdictRecord } from './wip-verdict-record'

interface Crossing {
	moved: ReadonlyArray<string>
	rerun: ReadonlyArray<string>
}

type CrossingRead = { crossing: Crossing } | { miss: string }

type MovesRead = { moved: ReadonlyArray<string> } | { miss: string }

const NO_BASE = 'no merge base to measure from'

interface Sides {
	moved: ReadonlyArray<string>
	main: ReadonlyArray<string>
	branch: ReadonlyArray<string>
}

async function names_between(from: string, to: string): Promise<ReadonlyArray<string>> {
	const text = await git_spawn.read(['diff', '--name-only', '--no-renames', from, to])

	return text.split('\n').filter((line) => line.length > 0)
}

async function sides_of(
	record_base: string,
	base: string,
	tree: string,
	record_tree: string,
): Promise<Sides> {
	return {
		moved: await names_between(record_tree, tree),
		main: await names_between(record_base, base),
		branch: await names_between(base, tree),
	}
}

// Why the move is more than `main`'s; `undefined` when it is `main`'s alone.
function foreign(sides: Sides): string | undefined {
	const outside = sides.moved.find((name) => !sides.main.includes(name))

	if (outside !== undefined) return `${outside} moved outside main's changes`

	const both = sides.branch.find((name) => sides.main.includes(name))

	return both === undefined ? undefined : `main and the branch both changed ${both}`
}

// A failed search counts as a reader: the review stands only where the search answered.
async function touched_reader(
	sides: Sides,
	root: string,
	base: string,
): Promise<string | undefined> {
	const read = await review_untouched_readers.read({ root, base, paths: sides.branch })
	const failed = read.readers.find((readers) => readers.has_failed)

	if (failed !== undefined) return `the readers of ${failed.target} could not be searched`

	const readers = new Set(read.readers.flatMap((entry) => entry.hits.map((hit) => hit.path)))
	const touched = sides.moved.find((name) => readers.has(name))

	return touched === undefined
		? undefined
		: `main changed ${touched}, a reader of the branch's change`
}

// Why the review read before the move no longer stands; `undefined` when the move is `main`'s alone and
// touches no reader of the branch's change.
async function merge_miss(sides: Sides, root: string, base: string): Promise<string | undefined> {
	return foreign(sides) ?? (await touched_reader(sides, root, base))
}

// The paths that moved since `stamp`'s tree, where only a `main` merge that touched no reader of the
// branch's change moved them; a miss otherwise.
async function since_stamp(stamp: FileMapStamp, tree: GateTree): Promise<MovesRead> {
	const parts = await moved_paths.moved_parts(stamp, tree)

	if (parts === undefined || tree.base === undefined) return { miss: NO_BASE }

	const sides = {
		moved: moved_paths.union_of(parts),
		main: parts.synced,
		branch: Object.keys(tree.files),
	}
	const miss = await merge_miss(sides, await git_command.repository_root(), tree.base)

	return miss === undefined ? { moved: sides.moved } : { miss }
}

async function rerun_of(
	checks: ReadonlyArray<string>,
	moved: ReadonlyArray<string>,
	root: string,
): Promise<ReadonlyArray<string>> {
	const is_ignored = check_inputs.prettier_ignored(root)
	const touched = await Promise.all(
		checks.map(async (label) => await check_inputs.touches_inputs(label, moved, is_ignored, root)),
	)

	return checks.filter((_label, index) => touched[index])
}

async function measured(
	record: VerdictRecord & { base: string },
	tree: string,
	base: string,
): Promise<CrossingRead> {
	const sides = await sides_of(record.base, base, tree, record.tree)
	const root = await git_command.repository_root()
	const miss = await merge_miss(sides, root, base)

	if (miss !== undefined) return { miss }

	return {
		crossing: { moved: sides.moved, rerun: await rerun_of(record.gate.checks, sides.moved, root) },
	}
}

// What moved between the record's tree and `tree`, and which recorded green checks it touched; a miss
// when the move is not a `main` merge alone or the record names no base this tree's base descends from.
async function cross(record: VerdictRecord, tree: string): Promise<CrossingRead> {
	const base = await change_base.resolved_through_merge()
	const { base: record_base } = record

	if (base === undefined || record_base === undefined) return { miss: NO_BASE }

	if (!(await git_ancestor.is_ancestor(record_base, base))) {
		const short = wip_verdict_record.short(record_base)

		return { miss: `the record's base ${short} is not behind this one` }
	}

	return await measured({ ...record, base: record_base }, tree, base)
}

const wip_verdict_moved = { cross, since_stamp }

export type { Crossing, CrossingRead, MovesRead }
export { wip_verdict_moved }
