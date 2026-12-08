import path from 'node:path'
import { line_targets } from '#scripts/lines/line-targets'
import { import_graph, type FileGraph } from './import-graph'

// The candidates of the "keep as one file" criterion (`prompts/coding-standards.md`, the new-file
// steps, joshuafolkken/kit#9524): a non-test file exactly one other non-test file imports. A test
// importing a file is not a second job using it, so it does not count. The list is for a person to
// judge — a single importer is a candidate, not a verdict — so the command never fails on it.

interface SingleImporter {
	file: string
	importer: string
}

const TEST_FILE = /\.test\.(?:ts|js)$/u

function is_test(file: string): boolean {
	return TEST_FILE.test(file)
}

function only_importer(file: string, reverse: FileGraph): string | undefined {
	if (is_test(file)) return undefined
	const importers = [...(reverse.get(file) ?? [])].filter((importer) => !is_test(importer))

	return importers.length === 1 ? importers[0] : undefined
}

function single_importers(files: ReadonlyArray<string>, root: string): Array<SingleImporter> {
	const reverse = import_graph.invert(import_graph.build_forward(files, root))
	const rows: Array<SingleImporter> = []

	for (const file of files) {
		const importer = only_importer(file, reverse)

		if (importer !== undefined) rows.push({ file, importer })
	}

	return rows.toSorted((left, right) => left.file.localeCompare(right.file))
}

function plural(count: number): string {
	return count === 1 ? 'file' : 'files'
}

function render(rows: ReadonlyArray<SingleImporter>, root: string): string {
	const lines = rows.map(
		(row) => `${path.relative(root, row.file)}  ← ${path.relative(root, row.importer)}`,
	)
	const total = `${String(rows.length)} ${plural(rows.length)} with a single importer`

	return [...lines, total].join('\n')
}

async function run(root: string): Promise<number> {
	const files = await line_targets.lint_target_files(root)

	console.info(render(single_importers(files, root), root))

	return 0
}

const single_importer = { render, run, single_importers }

export type { SingleImporter }
export { single_importer }
