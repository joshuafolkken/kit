import { existsSync } from 'node:fs'
import path from 'node:path'
import { git_spawn } from '#scripts/git/git-spawn'
import { review_stamps } from '#scripts/review/review-stamps'
import { review_tree } from '#scripts/review/review-tree'
import { test_related_deferred } from '#scripts/test/test-related-deferred'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { check_reuse, type CheckRecords } from './check-reuse'
import { gate_labels } from './gate-labels'
import type { GateStepResult } from './gate-report'
import type { GateTree } from './gate-tree'

// joshuafolkken/kit#3903: a main sync that brought in only `.claude/**/*.md` re-ran lint and the type
// check over sources neither had a reason to read again. Each scoped check now keeps its own record and
// is reused while none of its inputs moved — across a base move included.

const make_directory = temporary_directory('suite')
const read_git = vi.spyOn(git_spawn, 'read')
const read_tree = vi.spyOn(review_tree, 'read_changed_tree')
const { LINT_LABEL, TYPE_CHECK_LABEL } = gate_labels
const CSPELL = 'cspell'
const LABELS = [LINT_LABEL, TYPE_CHECK_LABEL, CSPELL]
const SOURCE = 'scripts/a.ts'
const FILES = { [SOURCE]: 'digest-a' }
const RECORDED: GateTree = { files: FILES, base: 'base-a' }
const SYNCED: GateTree = { files: FILES, base: 'base-b' }
const SKILL_DOC = '.claude/skills/x/SKILL.md'
const FAIL = 1

function records_in(prefix: string): CheckRecords {
	const directory = make_directory(`check-reuse-test-${prefix}`)

	return function record_of(label: string): string {
		return path.join(directory, `${label}.json`)
	}
}

function passed(label: string): GateStepResult {
	return { label, command: `josh ${label}`, exit_code: 0, output: '', elapsed_ms: 1 }
}

function all_passed(): Array<GateStepResult> {
	return LABELS.map((label) => passed(label))
}

function base_moved(...paths: ReadonlyArray<string>): void {
	read_git.mockResolvedValue(paths.map((name) => `${name}\0`).join(''))
}

async function reused(records: CheckRecords, tree: GateTree = SYNCED): Promise<Array<string>> {
	const reusable = await check_reuse.reusable_checks(LABELS, tree, records)

	return [...reusable.keys()]
}

// A full set of green records taken on `RECORDED`.
async function recorded(): Promise<CheckRecords> {
	const records = records_in('records-')

	await check_reuse.record_green_checks(all_passed(), RECORDED, records)

	return records
}

beforeEach(() => {
	read_git.mockReset()
	read_tree.mockResolvedValue(FILES)
})

describe('check_reuse — across a main sync', () => {
	it('reuses lint and the type check when the base moved only a prettier-ignored document', async () => {
		base_moved(SKILL_DOC)

		await expect(reused(await recorded())).resolves.toStrictEqual([LINT_LABEL, TYPE_CHECK_LABEL])
		expect(read_git).toHaveBeenCalledWith(expect.arrayContaining(['base-a', 'base-b']))
	})

	it('reuses nothing when the base moved a source module', async () => {
		base_moved(SKILL_DOC, 'scripts/b.ts')

		await expect(reused(await recorded())).resolves.toStrictEqual([])
	})

	it('reuses nothing when the base moved the lock file', async () => {
		base_moved('pnpm-lock.yaml')

		await expect(reused(await recorded())).resolves.toStrictEqual([])
	})

	it('reuses nothing when the base could not be resolved', async () => {
		const unresolved = { files: FILES, base: undefined }

		await expect(reused(await recorded(), unresolved)).resolves.toStrictEqual([])
	})

	it('reuses nothing when the changed-file map came back empty', async () => {
		const documents_only = { files: { [SKILL_DOC]: 'digest-doc' }, base: RECORDED.base }
		const records = records_in('unread-')

		read_tree.mockResolvedValue(documents_only.files)
		await check_reuse.record_green_checks(all_passed(), documents_only, records)

		await expect(reused(records, { files: {}, base: RECORDED.base })).resolves.toStrictEqual([])
	})

	it('reuses nothing when the base diff could not be read', async () => {
		read_git.mockRejectedValue(new Error('unknown revision'))

		await expect(reused(await recorded())).resolves.toStrictEqual([])
	})

	it('reuses nothing when a changed source moved on the branch itself', async () => {
		const edited = { files: { [SOURCE]: 'digest-b' }, base: RECORDED.base }

		await expect(reused(await recorded(), edited)).resolves.toStrictEqual([])
	})
})

describe('check_reuse.record_green_checks', () => {
	it('records the checks that passed and not the one that failed', async () => {
		const records = records_in('red-')
		const results = [{ ...passed(LINT_LABEL), exit_code: FAIL }, passed(TYPE_CHECK_LABEL)]

		await check_reuse.record_green_checks(results, RECORDED, records)

		await expect(reused(records, RECORDED)).resolves.toStrictEqual([TYPE_CHECK_LABEL])
	})

	// joshuafolkken/kit#7053: the fix after a red check reruns that check, not the green ones it left alone.
	it('reuses a red gate green check over a fix that moved none of its inputs', async () => {
		const records = records_in('fixed-')
		const results = [passed(LINT_LABEL), { ...passed(TYPE_CHECK_LABEL), exit_code: FAIL }]
		const fixed = { files: { ...FILES, [SKILL_DOC]: 'digest-fix' }, base: RECORDED.base }

		await check_reuse.record_green_checks(results, RECORDED, records)

		await expect(reused(records, fixed)).resolves.toStrictEqual([LINT_LABEL])
	})

	it('records nothing when the tree moved while the checks ran', async () => {
		const records = records_in('moved-')

		read_tree.mockResolvedValue({ [SOURCE]: 'digest-during' })
		await check_reuse.record_green_checks(all_passed(), RECORDED, records)

		await expect(reused(records, RECORDED)).resolves.toStrictEqual([])
	})
})

// joshuafolkken/kit#10077: the unit record carries the count of related tests the cap left to CI, so a
// reused unit step prints the count of the run it reuses, not of whatever tree `test:related` last saw.
const { UNIT_LABEL } = gate_labels
const DEFERRED = 3

describe('check_reuse — the deferred count on the unit record', () => {
	const NOTE = test_related_deferred.note_of(DEFERRED) ?? ''
	const CAP_LINE = `test:related: 150 test files run, ${String(DEFERRED)} ${test_related_deferred.DEFERRED_MARK}`

	it('records the count a run unit step printed', async () => {
		const records = records_in('deferred-run-')

		await check_reuse.record_green_checks(
			[{ ...passed(UNIT_LABEL), output: CAP_LINE }],
			RECORDED,
			records,
		)

		expect(check_reuse.recorded_deferred(UNIT_LABEL, records)).toBe(DEFERRED)
	})

	it('carries the count of a reused unit step forward into the rewritten record', async () => {
		const records = records_in('deferred-reused-')
		const reused_unit = { ...passed(UNIT_LABEL), reused_at: 'earlier', deferred_note: NOTE }

		await check_reuse.record_green_checks([reused_unit], RECORDED, records)

		expect(check_reuse.recorded_deferred(UNIT_LABEL, records)).toBe(DEFERRED)
	})

	it('records no count when nothing was deferred', async () => {
		const records = records_in('deferred-none-')

		await check_reuse.record_green_checks([passed(UNIT_LABEL)], RECORDED, records)

		expect(check_reuse.recorded_deferred(UNIT_LABEL, records)).toBeUndefined()
	})
})

// A carried verdict (`wip-verdict-carry.ts`, `shared-gate-record.ts`) has no output to read it from.
describe('check_reuse.write_green_labels — the deferred count', () => {
	it.each([
		['the test:related record of this tree', FILES, DEFERRED],
		['no count from a test:related record of another tree', { [SOURCE]: 'digest-b' }, undefined],
	])('a carried unit verdict takes %s', (_case, files, expected) => {
		const records = records_in('deferred-carried-')

		vi.spyOn(review_stamps.test_related_stamp, 'read').mockReturnValueOnce({
			taken_at: 'earlier',
			files,
			deferred: DEFERRED,
		})
		check_reuse.write_green_labels([UNIT_LABEL], RECORDED, records)

		expect(check_reuse.recorded_deferred(UNIT_LABEL, records)).toBe(expected)
	})
})

// joshuafolkken/kit#9236: a carried gate verdict writes the same records without results of its own.
describe('check_reuse.write_green_labels', () => {
	it('records the named labels alone, and never an undeclared one', async () => {
		const records = records_in('labels-')

		check_reuse.write_green_labels([LINT_LABEL, 'undeclared'], RECORDED, records)

		await expect(reused(records, RECORDED)).resolves.toStrictEqual([LINT_LABEL])
		expect(existsSync(records('undeclared'))).toBe(false)
	})
})

// joshuafolkken/kit#4495: each record carries the fingerprint of its own check's tools and environment.
describe('check_reuse — the inputs fingerprint', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('reuses nothing when a declared environment variable changed since the records', async () => {
		const records = await recorded()

		vi.stubEnv('NODE_ENV', 'production')

		await expect(reused(records, RECORDED)).resolves.toStrictEqual([])
	})

	it('keeps reusing a check whose declaration leaves the changed variable out', async () => {
		const records = await recorded()

		vi.stubEnv('TZ', 'Etc/GMT+12')

		await expect(reused(records, RECORDED)).resolves.toStrictEqual(LABELS)
	})
})

// joshuafolkken/kit#5156: cspell reads every file, so `check:related` reuses its record only while
// nothing moved.
describe('check_reuse — cspell', () => {
	it('reuses cspell over the tree it was recorded on', async () => {
		const records = await recorded()

		await expect(reused(records, RECORDED)).resolves.toContain(CSPELL)
	})

	it('reuses no cspell once any file moved, a document included', async () => {
		const records = await recorded()

		base_moved(SKILL_DOC)

		await expect(reused(records)).resolves.not.toContain(CSPELL)
	})
})
