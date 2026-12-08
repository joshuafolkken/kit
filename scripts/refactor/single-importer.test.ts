import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { line_targets } from '#scripts/lines/line-targets'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'
import { single_importer } from './single-importer'

const root = temporary_directory('suite')('single-importer-')

const SOURCES: Record<string, string> = {
	'a.ts': 'export const a = 1\n',
	'b.ts': "import { a } from './a'\nimport { c } from './c'\nimport { e } from './e'\n",
	'c.ts': 'export const c = 1\n',
	'd.ts': "import { c } from './c'\n",
	'e.ts': 'export const e = 1\n',
	'e.test.ts': "import { e } from './e'\n",
	'x.test.ts': 'export const x = 1\n',
	'y.ts': "import { x } from './x.test'\n",
}

const files = Object.entries(SOURCES).map(([name, body]) => {
	const file = path.join(root, name)

	writeFileSync(file, body)

	return file
})

function listed(): ReadonlyArray<string> {
	return single_importer.single_importers(files, root).map((row) => path.relative(root, row.file))
}

describe('single_importer.single_importers', () => {
	it('lists a file exactly one non-test file imports', () => {
		expect(listed()).toContain('a.ts')
	})

	it('does not list a file two files import', () => {
		expect(listed()).not.toContain('c.ts')
	})

	it('does not count a test importer as a second importer', () => {
		expect(listed()).toContain('e.ts')
	})

	it('never lists a test file', () => {
		expect(listed()).not.toContain('x.test.ts')
	})

	it('names the one importer beside the file', () => {
		const row = single_importer.single_importers(files, root).find((item) => item.file === files[0])

		expect(row?.importer).toBe(path.join(root, 'b.ts'))
	})
})

describe('single_importer.render', () => {
	it('prints one line per file and the count', () => {
		const output = single_importer.render(
			[{ file: files[0] ?? '', importer: files[1] ?? '' }],
			root,
		)

		expect(output).toBe('a.ts  ← b.ts\n1 file with a single importer')
	})

	it('pluralizes the count', () => {
		expect(single_importer.render([], root)).toBe('0 files with a single importer')
	})
})

describe('single_importer.run', () => {
	it('prints the candidates of every lint target and exits zero', async () => {
		vi.spyOn(line_targets, 'lint_target_files').mockResolvedValue(files)
		const info = vi.spyOn(console, 'info').mockReturnValue()

		expect(await single_importer.run(root)).toBe(0)
		expect(info).toHaveBeenCalledWith(
			single_importer.render(single_importer.single_importers(files, root), root),
		)
	})
})
