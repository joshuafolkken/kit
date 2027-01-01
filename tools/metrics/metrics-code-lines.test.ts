import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { line_budget } from '#scripts/lines/line-budget'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metrics_code_lines } from './metrics-code-lines'
import type { LineStore } from './metrics-line-cache'

const ROOT = path.resolve('/repository')
const FILE = path.join(ROOT, 'scripts/example.ts')
const OPTIONS = { max: 300, skipBlankLines: true, skipComments: true }

const COUNTED_LINES = 7
const linted: Array<string> = []

// Every file Oxlint is asked about reads as `COUNTED_LINES` code lines.
beforeEach(() => {
	linted.length = 0
	vi.spyOn(line_budget, 'oxlint_counts').mockImplementation(async ({ paths }) => {
		linted.push(...paths)

		return await new Map(paths.map((file) => [file, COUNTED_LINES]))
	})
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('metrics_code_lines.code_line_counts', () => {
	// joshuafolkken/kit#9524: the lint config sets no file line limit, so the metric brings its own
	// ruler — the code-line skips — and counts every file rather than none.
	it('counts every file with its own code-line ruler, in the tree it was asked about', async () => {
		const counts = await metrics_code_lines.code_line_counts([FILE], ROOT)

		expect([...counts]).toStrictEqual([[FILE, COUNTED_LINES]])
		expect(line_budget.oxlint_counts).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ options: OPTIONS, paths: [FILE] }),
			ROOT,
		)
	})

	it('totals nothing for a tree that holds no script file', async () => {
		expect(await metrics_code_lines.code_line_counts([], ROOT)).toStrictEqual(new Map())
	})

	it('fails with the run rather than reading it as a tree with no code', async () => {
		const failure = new Error('no readable report')

		vi.spyOn(line_budget, 'oxlint_counts').mockRejectedValue(failure)

		await expect(metrics_code_lines.code_line_counts([FILE], ROOT)).rejects.toThrow(failure)
	})
})

const make_directory = temporary_directory()

function memory_store(): LineStore {
	const entries = new Map<string, number>()

	return {
		load: (): ReadonlyMap<string, number> => new Map(entries),
		save: (fresh): void => {
			for (const [key, count] of fresh) entries.set(key, count)
		},
	}
}

const DIRECTORY_PREFIX = 'josh-metrics-lines-'
const FIRST_TEXT = 'const a = 1\n'

// joshuafolkken/kit#8205: a file whose text is unchanged since a run counted it is not counted again.
describe('metrics_code_lines.code_line_counts with a store', () => {
	it('counts a file once and answers the stored count after', async () => {
		const file = path.join(make_directory(DIRECTORY_PREFIX), 'example.ts')

		writeFileSync(file, FIRST_TEXT)
		const store = memory_store()
		const first = await metrics_code_lines.code_line_counts([file], ROOT, store)
		const second = await metrics_code_lines.code_line_counts([file], ROOT, store)

		expect(linted).toStrictEqual([file])
		expect([...first]).toStrictEqual([[file, COUNTED_LINES]])
		expect([...second]).toStrictEqual([...first])
	})

	it('counts again only the file whose text changed', async () => {
		const directory = make_directory(DIRECTORY_PREFIX)
		const [kept, edited] = [path.join(directory, 'kept.ts'), path.join(directory, 'edited.ts')]

		writeFileSync(kept, FIRST_TEXT)
		writeFileSync(edited, FIRST_TEXT.replace('a', 'b'))
		const store = memory_store()

		await metrics_code_lines.code_line_counts([kept, edited], ROOT, store)
		writeFileSync(edited, 'const b = 2\n')
		await metrics_code_lines.code_line_counts([kept, edited], ROOT, store)

		expect(linted).toStrictEqual([kept, edited, edited])
	})
})

describe('metrics_code_lines.code_line_counts on a file Oxlint is silent on', () => {
	it('reads it as no code line and stores that', async () => {
		const file = path.join(make_directory(DIRECTORY_PREFIX), 'comments-only.ts')

		writeFileSync(file, '// a comment\n')
		const store = memory_store()

		vi.spyOn(line_budget, 'oxlint_counts').mockResolvedValue(new Map())
		const counts = await metrics_code_lines.code_line_counts([file], ROOT, store)

		expect([...counts]).toStrictEqual([[file, 0]])
		expect([...store.load().values()]).toStrictEqual([0])
	})
})
