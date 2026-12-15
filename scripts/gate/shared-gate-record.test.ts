import { copyFileSync, existsSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { review_stamps } from '#scripts/review/review-stamps'
import { review_tree } from '#scripts/review/review-tree'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { CheckRecords } from './check-reuse'
import { gate_labels } from './gate-labels'
import { gate_plan } from './gate-plan'
import type { GateStepResult } from './gate-report'
import { gate_skip } from './gate-skip'
import type { GateTree } from './gate-tree'
import { hook_gate_reuse } from './hook-gate-reuse'
import { shared_gate_record } from './shared-gate-record'
import { tree_verdict } from './tree-verdict'
import { verification_gate } from './verification-gate'
import { verification_inputs } from './verification-inputs'
import { whole_tree_reuse } from './whole-tree-reuse'

// A green gate taken in one work tree is reused by another holding the same content: the record is
// keyed on the tree's content hash, compared field by field on read, and adopted into the reading
// checkout's own records.

const make_directory = temporary_directory()
const { LINT_LABEL, TYPE_CHECK_LABEL } = gate_labels
const CHECKS = [LINT_LABEL, TYPE_CHECK_LABEL]
const FILE = 'scripts/a.ts'
const TREE: GateTree = { files: { [FILE]: 'digest-a' }, base: 'base-a' }
const OTHER_TREE: GateTree = { files: { [FILE]: 'digest-b' }, base: 'base-a' }
const ONE_BYTE_OFF: GateTree = { files: { [FILE]: 'digest-A' }, base: 'base-a' }
const OTHER_BASE: GateTree = { files: TREE.files, base: 'base-b' }
const FOREIGN_UID = 4_242_424
const PLANTED = 'planted.json'
const CARRY_MISS = 'the operation carries another tree'

interface World {
	shared: string
	// The reading checkout's own records, apart from the writing one's.
	targets: {
		locate: (tree: GateTree) => string
		gate: string
		records: CheckRecords
	}
}

function locate_in(directory: string): (tree: GateTree) => string {
	return function locate(tree: GateTree): string {
		return path.join(directory, `${tree_verdict.tree_hash(tree)}.json`)
	}
}

function world(): World {
	const shared = make_directory('shared-gate-record-shared-')
	const local = make_directory('shared-gate-record-local-')

	return {
		shared,
		targets: {
			locate: locate_in(shared),
			gate: path.join(local, 'gate.json'),
			records: (label) => path.join(local, `${label}.json`),
		},
	}
}

function written(at: World, tree: GateTree = TREE, checks: ReadonlyArray<string> = CHECKS): World {
	shared_gate_record.write(tree, checks, at.targets.locate)

	return at
}

function passed(label: string, output = ''): GateStepResult {
	return { label, command: `josh ${label}`, exit_code: 0, output, elapsed_ms: 1 }
}

// The live tree and gate record mocked away, so only the shared write is observed.
function armed_write(): MockInstance<typeof shared_gate_record.write> {
	vi.spyOn(review_tree, 'read_changed_tree').mockResolvedValue(TREE.files)
	vi.spyOn(review_stamps.gate_stamp, 'write').mockReturnValue('')

	return vi.spyOn(shared_gate_record, 'write').mockReturnValue()
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('shared_gate_record — adopting a green gate another work tree took', () => {
	it('adopts a record with the same files, base and inputs into this checkout', () => {
		const at = written(world())

		expect(gate_skip.gate_reuse(TREE.files, TREE.base, at.targets.gate)).toHaveProperty('miss')
		expect(shared_gate_record.adopt(TREE, at.targets)?.files).toStrictEqual(TREE.files)
		expect(existsSync(at.targets.gate)).toBe(true)
		expect(CHECKS.every((label) => existsSync(at.targets.records(label)))).toBe(true)
		expect(gate_skip.gate_reuse(TREE.files, TREE.base, at.targets.gate)).toHaveProperty('stamp')
	})

	it('keeps two trees apart', () => {
		const at = written(written(world()), OTHER_TREE)

		expect(shared_gate_record.adopt(TREE, at.targets)?.files).toStrictEqual(TREE.files)
		expect(shared_gate_record.adopt(OTHER_TREE, at.targets)?.files).toStrictEqual(OTHER_TREE.files)
	})

	it('makes a whole-tree gate reusable through the labels it imports', async () => {
		const labels = gate_plan.whole_tree_labels(true)
		const at = written(world(), TREE, labels)

		await expect(whole_tree_reuse.is_reused(TREE, at.targets.records)).resolves.toBe(false)
		shared_gate_record.adopt(TREE, at.targets)
		await expect(whole_tree_reuse.is_reused(TREE, at.targets.records)).resolves.toBe(true)
	})
})

describe('shared_gate_record — records that do not describe this tree', () => {
	it.each([
		['a file one byte off', ONE_BYTE_OFF],
		['another merge base', OTHER_BASE],
	])('misses on %s', (_name, tree) => {
		const at = written(world())

		expect(shared_gate_record.adopt(tree, at.targets)).toBeUndefined()
		expect(existsSync(at.targets.gate)).toBe(false)
	})

	it('misses when the checks inputs moved since the write', () => {
		const at = written(world())
		const source = at.targets.locate(TREE)
		const locate = vi.fn(() => source)

		vi.spyOn(verification_inputs, 'fingerprint').mockReturnValue('other-inputs')

		expect(shared_gate_record.adopt(TREE, { ...at.targets, locate })).toBeUndefined()
		expect(locate).toHaveBeenCalled()
	})

	it('misses a record whose content disagrees with the key it sits under', () => {
		const at = written(world())

		copyFileSync(at.targets.locate(TREE), at.targets.locate(OTHER_TREE))

		expect(shared_gate_record.adopt(OTHER_TREE, at.targets)).toBeUndefined()
	})
})

describe('shared_gate_record — a planted file', () => {
	it('misses a record behind a symlink', () => {
		const at = world()
		const planted = path.join(at.shared, PLANTED)

		shared_gate_record.write(OTHER_TREE, CHECKS, () => planted)
		symlinkSync(planted, at.targets.locate(OTHER_TREE))

		expect(shared_gate_record.adopt(OTHER_TREE, at.targets)).toBeUndefined()
	})

	it('misses a record another account owns', () => {
		const at = written(world())

		vi.spyOn(process, 'getuid').mockReturnValue(FOREIGN_UID)

		expect(shared_gate_record.adopt(TREE, at.targets)).toBeUndefined()
	})
})

describe('shared_gate_record — a tree with nothing to key on', () => {
	it.each([
		['an empty map', { files: {}, base: 'base-a' }],
		['no base', { files: TREE.files, base: undefined }],
	])('neither looks up nor writes for %s', (_name, tree: GateTree) => {
		const at = world()
		const locate = vi.fn(at.targets.locate)

		shared_gate_record.write(tree, CHECKS, locate)

		expect(shared_gate_record.adopt(tree, { ...at.targets, locate })).toBeUndefined()
		expect(locate).not.toHaveBeenCalled()
	})
})

describe('gate_skip — the shared fallback', () => {
	it('adopts on a local miss with the default record', () => {
		const stamp = { taken_at: 'then', files: TREE.files, base: 'base-a' }
		const adopt = vi.spyOn(shared_gate_record, 'adopt').mockReturnValue(stamp)

		vi.spyOn(review_stamps.gate_stamp, 'read').mockReturnValue(undefined)

		expect(gate_skip.gate_reuse(TREE.files, TREE.base)).toStrictEqual({ stamp })
		expect(adopt).toHaveBeenCalledWith(TREE)
	})

	it('never reads the shared record for a planted source', () => {
		const adopt = vi.spyOn(shared_gate_record, 'adopt')

		gate_skip.gate_reuse(TREE.files, TREE.base, path.join(world().shared, 'gate.json'))

		expect(adopt).not.toHaveBeenCalled()
	})

	it('refuses a hook tree the operation does not carry before any shared lookup', () => {
		const adopt = vi.spyOn(shared_gate_record, 'adopt')
		const reuse = hook_gate_reuse.hook_reuse({
			tree: TREE,
			is_tree_carried: false,
			carry_miss: CARRY_MISS,
			extra_arguments: [],
			force_env: 'JOSH_TEST_FORCE_SHARED',
		})

		expect(reuse).toStrictEqual({ miss: CARRY_MISS })
		expect(adopt).not.toHaveBeenCalled()
	})
})

describe('verification_gate — writing the shared record', () => {
	it('shares a silent green gate with the labels that passed', async () => {
		const write = armed_write()
		const results = CHECKS.map((label) => passed(label))

		await verification_gate.record_green_gate(results, TREE.files, undefined, TREE.base)

		expect(write).toHaveBeenCalledWith(TREE, CHECKS)
	})

	it.each([
		['a noisy green gate', [passed(LINT_LABEL, 'warning: something')], undefined],
		['a planted target', [passed(LINT_LABEL)], PLANTED],
	])('does not share %s', async (_name, results, target) => {
		const write = armed_write()

		await verification_gate.record_green_gate(results, TREE.files, target, TREE.base)

		expect(write).not.toHaveBeenCalled()
	})
})
