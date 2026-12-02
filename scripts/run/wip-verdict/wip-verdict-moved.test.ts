import { check_inputs } from '#scripts/gate/check-inputs'
import { change_base } from '#scripts/git/change-base'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_command } from '#scripts/git/git-command'
import { git_spawn } from '#scripts/git/git-spawn'
import { review_untouched_readers } from '#scripts/review/review-untouched-readers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wip_verdict_moved } from './wip-verdict-moved'
import type { VerdictRecord } from './wip-verdict-record'

// joshuafolkken/kit#9302: a recorded verdict measured across a `main` merge.

const RECORD_BASE = 'd'.repeat(40)
const BASE = 'e'.repeat(40)
const RECORD_TREE = 'b'.repeat(40)
const TREE = 'a'.repeat(40)
const TAKEN_AT = '2026-12-02T00:00:00.000Z'
const RECORD: VerdictRecord = {
	tree: RECORD_TREE,
	inputs: 'inputs',
	branch: 'wip/x',
	base: RECORD_BASE,
	gate: { taken_at: TAKEN_AT, checks: ['lint', 'cspell'] },
	review: { rounds: 1, findings: [] },
	created_at: TAKEN_AT,
}

interface Diffs {
	moved: ReadonlyArray<string>
	main: ReadonlyArray<string>
	branch: ReadonlyArray<string>
}

const UNRELATED: Diffs = { moved: ['docs/m.md'], main: ['docs/m.md'], branch: ['src/b.ts'] }

function spy_diffs(diffs: Diffs): void {
	const by_range = new Map([
		[`${RECORD_TREE} ${TREE}`, diffs.moved],
		[`${RECORD_BASE} ${BASE}`, diffs.main],
		[`${BASE} ${TREE}`, diffs.branch],
	])

	vi.spyOn(git_spawn, 'read').mockImplementation(async (args) => {
		const names = by_range.get(args.slice(-2).join(' ')) ?? []

		return await names.join('\n')
	})
}

function spy_readers(paths: ReadonlyArray<string>, has_failed = false): void {
	const hits = paths.map((name) => ({ path: name, line: '1', excerpt: 'b' }))
	const readers = [{ target: 'src/b.ts', origin: 'b', hits, has_failed }]

	vi.spyOn(review_untouched_readers, 'read').mockResolvedValue({
		readers,
		omitted: 0,
		has_failed,
	})
}

beforeEach(() => {
	vi.spyOn(change_base, 'resolved_through_merge').mockResolvedValue(BASE)
	vi.spyOn(git_ancestor, 'is_ancestor').mockResolvedValue(true)
	vi.spyOn(git_command, 'repository_root').mockResolvedValue('/repo')
	vi.spyOn(check_inputs, 'prettier_ignored').mockReturnValue(async () => false)
	vi.spyOn(check_inputs, 'touches_inputs').mockImplementation(async (label) => label === 'cspell')
	spy_diffs(UNRELATED)
	spy_readers([])
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('wip_verdict_moved.cross — a merge of main alone', () => {
	it('crosses, re-running only the checks whose inputs moved', async () => {
		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			crossing: { moved: ['docs/m.md'], rerun: ['cspell'] },
		})
		expect(check_inputs.touches_inputs).toHaveBeenCalledWith(
			'lint',
			['docs/m.md'],
			expect.any(Function),
			'/repo',
		)
	})
})

describe('wip_verdict_moved.cross — more than a merge of main', () => {
	it('misses when a path moved outside main', async () => {
		spy_diffs({ ...UNRELATED, moved: ['src/b.ts'] })

		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			miss: "src/b.ts moved outside main's changes",
		})
	})

	it('misses when main and the branch both changed a path', async () => {
		spy_diffs({ ...UNRELATED, main: ['docs/m.md', 'src/b.ts'] })

		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			miss: 'main and the branch both changed src/b.ts',
		})
	})

	it("misses when main changed a reader of the branch's change", async () => {
		spy_readers(['docs/m.md'])

		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			miss: "main changed docs/m.md, a reader of the branch's change",
		})
	})

	it('misses when the readers could not be searched', async () => {
		spy_readers([], true)

		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			miss: 'the readers of src/b.ts could not be searched',
		})
	})
})

describe('wip_verdict_moved.cross — no base to measure from', () => {
	it('misses for a record without a base', async () => {
		await expect(wip_verdict_moved.cross({ ...RECORD, base: undefined }, TREE)).resolves.toEqual({
			miss: 'no merge base to measure from',
		})
	})

	it('misses when the record base is not behind this one', async () => {
		vi.mocked(git_ancestor.is_ancestor).mockResolvedValue(false)

		await expect(wip_verdict_moved.cross(RECORD, TREE)).resolves.toEqual({
			miss: "the record's base dddddddddddd is not behind this one",
		})
	})
})
