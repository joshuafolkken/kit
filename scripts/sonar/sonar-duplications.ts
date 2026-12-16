import { z } from 'zod'
import { sonar_new_code } from './sonar-new-code'
import { sonar_project, type SonarRead } from './sonar-project'

// Where a pull request's new duplicated blocks are, for the `sonar:new-code` report: the files that
// carry `new_duplicated_blocks` (`api/measures/component_tree`), then each file's duplicated line
// ranges (`api/duplications/show`). Display only — a read that fails becomes a note line and never
// changes the verdict, which reads the project-wide count alone.

const TREE_PATH = '/api/measures/component_tree'
const SHOW_PATH = '/api/duplications/show'
const DUPLICATED_BLOCKS_METRIC = 'new_duplicated_blocks'
const FILE_QUALIFIER = 'FIL'
// The API's largest page; a pull request with more duplicated files than this shows the first page.
const TREE_PAGE_SIZE = '500'
const LINE_PREFIX = 'duplicated'
const GROUP_INDENT = '  '
const RANGE_SEPARATOR = ' = '

// `looseObject` so a field SonarCloud adds later does not fail the parse; only the fields the report
// reads are declared. A `new_*` metric carries its value under `periods`.
const optional_string = z.string().optional()
const period_schema = z.looseObject({ value: optional_string })
const periods = z.array(period_schema).optional()
const measure_schema = z.looseObject({ metric: z.string(), value: optional_string, periods })
const measures = z.array(measure_schema)
const tree_component_schema = z.looseObject({ key: z.string(), path: optional_string, measures })
const tree_schema = z.looseObject({ components: z.array(tree_component_schema) })
// `_ref` keeps the API's own spelling: the key into `files`.
const block_schema = z.looseObject({ from: z.number(), size: z.number(), _ref: z.string() })
const group_schema = z.looseObject({ blocks: z.array(block_schema) })
const show_file_schema = z.looseObject({ key: z.string(), name: optional_string })
const files_schema = z.record(z.string(), show_file_schema)
const show_schema = z.looseObject({ duplications: z.array(group_schema), files: files_schema })

type TreeComponent = z.infer<typeof tree_component_schema>
type DuplicationsShow = z.infer<typeof show_schema>

interface DuplicatedFile {
	key: string
	label: string
	blocks: number
}

function tree_url(project_key: string, pull_request: string): string {
	return sonar_project.api_url(TREE_PATH, {
		component: project_key,
		pullRequest: pull_request,
		metricKeys: DUPLICATED_BLOCKS_METRIC,
		qualifiers: FILE_QUALIFIER,
		ps: TREE_PAGE_SIZE,
	})
}

function show_url(file_key: string, pull_request: string): string {
	return sonar_project.api_url(SHOW_PATH, { key: file_key, pullRequest: pull_request })
}

function duplicated_file(component: TreeComponent): DuplicatedFile {
	const measure = component.measures.find((entry) => entry.metric === DUPLICATED_BLOCKS_METRIC)
	const blocks = sonar_new_code.measure_value(measure) ?? 0

	return { key: component.key, label: component.path ?? component.key, blocks }
}

function duplicated_files(tree: z.infer<typeof tree_schema>): ReadonlyArray<DuplicatedFile> {
	return tree.components
		.map((component) => duplicated_file(component))
		.filter((file) => file.blocks > 0)
}

function block_range(
	block: z.infer<typeof block_schema>,
	files: DuplicationsShow['files'],
): string {
	const file = files[block._ref]
	const name = file?.name ?? file?.key ?? block._ref

	return `${name}:${String(block.from)}-${String(block.from + block.size - 1)}`
}

function group_line(group: z.infer<typeof group_schema>, files: DuplicationsShow['files']): string {
	const ranges = group.blocks.map((block) => block_range(block, files))

	return `${GROUP_INDENT}${ranges.join(RANGE_SEPARATOR)}`
}

// One head line per file, then one indented line per duplication group: every block of the group as
// `<file>:<first>-<last>`, joined with ` = `.
function file_lines(file: DuplicatedFile, read: SonarRead<DuplicationsShow>): Array<string> {
	const head = `${LINE_PREFIX}\t${file.label}\t${String(file.blocks)} new block(s)`
	if ('error' in read) return [`${head}\t(ranges unreadable: ${read.error})`]

	const groups = read.data.duplications.map((group) => group_line(group, read.data.files))

	return [head, ...groups]
}

async function located_file(file: DuplicatedFile, pull_request: string): Promise<Array<string>> {
	const read = await sonar_project.fetch_json(show_url(file.key, pull_request), show_schema)

	return file_lines(file, read)
}

// The lines that say where the new duplicated blocks are, or one note line when the file list
// cannot be read.
async function locate(project_key: string, pull_request: string): Promise<ReadonlyArray<string>> {
	const tree = await sonar_project.fetch_json(tree_url(project_key, pull_request), tree_schema)
	if ('error' in tree) return [`${LINE_PREFIX}: files unreadable (${tree.error})`]

	const located = duplicated_files(tree.data)
	const lines = await Promise.all(
		located.map(async (file) => await located_file(file, pull_request)),
	)

	return lines.flat()
}

const sonar_duplications = {
	locate,
	measure_schema,
	show_url,
	tree_url,
}

export { sonar_duplications }
