import path from 'node:path'
import { find_local_bin_upwards } from '#scripts/build/local-bin'
import { buffered_process } from '#scripts/lib/buffered-process'
import { json_value } from '#scripts/lib/json-value'
import { SUITE_TIMEOUT_MS } from '#scripts/lib/timeouts'
import { eslint_heap } from '#scripts/lint/eslint-heap'
import { linter_choice } from '#scripts/lint/linter-choice'
import { execa, type Options, type Result } from 'execa'
import { z } from 'zod'

// The mechanical half of `prompts/refactoring.md`: the refactoring
// priorities the linter already decides. Rather than read the checklist and grep by hand, the project's
// own linter (`linter-choice.ts`) is asked in JSON and its findings are bucketed into the checklist's
// items.
//
// **The count is the gate's own, not a second one.** As in `line-budget.ts`, the project's linter is
// spawned — its findings, its rule severities — so this can never disagree with `pnpm josh gate`
// about what is there. `local/namespace-object-export` is now among the rules queried — the rule
// exists, so the oracle reads it like any other rather than deferring it to the gate. Only the two
// priorities with no rule stay prose (side-effect idempotency and "similar UI structure"), and the
// prompt's rule list is generated from CATEGORIES (`tools/document/generate-lint-prose.ts`).

const ESLINT_BIN = 'eslint'
const PNPM = 'pnpm'
const PNPM_EXEC = 'exec'
// Honor the same inline configuration as the gate, including external-format naming exceptions.
const FORMAT_FLAGS: ReadonlyArray<string> = ['--format', 'json']

type Priority = 'high' | 'medium' | 'low'
const HIGH: Priority = 'high'
const MEDIUM: Priority = 'medium'
const LOW: Priority = 'low'

interface RefactorCategory {
	key: string
	label: string
	priority: Priority
	rules: ReadonlyArray<string>
}

// The refactoring priorities ESLint decides, each with the rules that populate it — the high- and
// medium-priority convergence items plus the one low-priority item (unused code), which is reported
// but never counted toward convergence. `pnpm josh command:derive` writes this list into the prompt.
const CATEGORIES: ReadonlyArray<RefactorCategory> = [
	{
		key: 'lines-complexity',
		label: 'lines & complexity',
		priority: HIGH,
		rules: ['max-lines-per-function', 'complexity', 'sonarjs/cognitive-complexity'],
	},
	{
		key: 'type-safety',
		label: 'type safety',
		priority: HIGH,
		rules: ['@typescript-eslint/no-explicit-any'],
	},
	{
		key: 'namespace-export',
		label: 'namespace-object export',
		priority: HIGH,
		rules: ['local/namespace-object-export'],
	},
	{
		key: 'duplicate-code',
		label: 'duplicate code',
		priority: HIGH,
		rules: ['sonarjs/no-identical-functions'],
	},
	{
		key: 'duplicate-string',
		label: 'duplicate string',
		priority: MEDIUM,
		rules: ['sonarjs/no-duplicate-string'],
	},
	{
		key: 'magic-number',
		label: 'magic number',
		priority: MEDIUM,
		rules: ['@typescript-eslint/no-magic-numbers'],
	},
	{
		key: 'naming-convention',
		label: 'variable naming',
		priority: MEDIUM,
		rules: ['@typescript-eslint/naming-convention'],
	},
	{
		key: 'unused-code',
		label: 'unused code',
		priority: LOW,
		rules: ['@typescript-eslint/no-unused-vars'],
	},
]

// The code Oxlint reports each category rule under → the rule's ESLint name, which the categories, the
// report and the prompt use. `kit` is the plugin kit's `oxlint.config.ts` names.
const OXLINT_CODES: ReadonlyMap<string, string> = new Map([
	['eslint(max-lines-per-function)', 'max-lines-per-function'],
	['eslint(complexity)', 'complexity'],
	['sonarjs(cognitive-complexity)', 'sonarjs/cognitive-complexity'],
	['typescript(no-explicit-any)', '@typescript-eslint/no-explicit-any'],
	['kit(namespace-object-export)', 'local/namespace-object-export'],
	['sonarjs(no-identical-functions)', 'sonarjs/no-identical-functions'],
	['sonarjs(no-duplicate-string)', 'sonarjs/no-duplicate-string'],
	['eslint(no-magic-numbers)', '@typescript-eslint/no-magic-numbers'],
	['kit(naming-convention)', '@typescript-eslint/naming-convention'],
	['eslint(no-unused-vars)', '@typescript-eslint/no-unused-vars'],
])

const diagnostic_schema = z.object({
	code: z.string().optional(),
	filename: z.string(),
	labels: z.array(z.object({ span: z.object({ line: z.number() }) })),
})
const oxlint_report_schema = z.object({ diagnostics: z.array(diagnostic_schema) })

const message_schema = z.object({
	ruleId: z.string().nullish(),
	line: z.number().nullish(),
})
const results_schema = z.array(
	z.object({ filePath: z.string(), messages: z.array(message_schema) }),
)
type LintResult = z.infer<typeof results_schema>[number]

interface Candidate {
	location: string
	rule: string
}

interface CategoryResult {
	key: string
	label: string
	priority: Priority
	candidates: ReadonlyArray<Candidate>
}

// Rule id → the category it belongs to, built once so `categorize` is a lookup rather than a scan of
// every category per message.
function rule_index(): ReadonlyMap<string, RefactorCategory> {
	const index = new Map<string, RefactorCategory>()

	for (const category of CATEGORIES) for (const rule of category.rules) index.set(rule, category)

	return index
}

const RULE_INDEX = rule_index()

type Message = z.infer<typeof message_schema>

function message_category(rule_id: Message['ruleId']): RefactorCategory | undefined {
	return rule_id === null || rule_id === undefined ? undefined : RULE_INDEX.get(rule_id)
}

function candidate_of(message: Message, root: string, file_path: string): Candidate {
	const location = `${path.relative(root, file_path)}:${String(message.line ?? 0)}`

	return { location, rule: message.ruleId ?? '' }
}

function collect_message(
	message: Message,
	root: string,
	file_path: string,
	buckets: Map<string, Array<Candidate>>,
): void {
	const category = message_category(message.ruleId)

	if (category === undefined) return

	buckets.get(category.key)?.push(candidate_of(message, root, file_path))
}

function candidates_by_category(
	results: LintResult,
	root: string,
	buckets: Map<string, Array<Candidate>>,
): void {
	for (const message of results.messages) collect_message(message, root, results.filePath, buckets)
}

function empty_buckets(): Map<string, Array<Candidate>> {
	const buckets = new Map<string, Array<Candidate>>()

	for (const category of CATEGORIES) buckets.set(category.key, [])

	return buckets
}

// The categories with their candidates, in the fixed order above so the report reads the same every
// run. A category with no findings is kept, printed as zero rather than dropped.
function categorize(results: Array<LintResult>, root: string): ReadonlyArray<CategoryResult> {
	const buckets = empty_buckets()

	for (const result of results) candidates_by_category(result, root, buckets)

	return CATEGORIES.map((category) => ({
		key: category.key,
		label: category.label,
		priority: category.priority,
		candidates: buckets.get(category.key) ?? [],
	}))
}

function eslint_command(root: string, files: ReadonlyArray<string>): ReadonlyArray<string> {
	const shim = find_local_bin_upwards(root, ESLINT_BIN)
	const args = [...FORMAT_FLAGS, ...files]

	return shim === undefined ? [PNPM, PNPM_EXEC, ESLINT_BIN, ...args] : [shim, ...args]
}

function parse_results(raw: string | undefined = 'null'): Array<LintResult> | undefined {
	return json_value.parse_with(raw, results_schema)
}

function execution_results(stdout: string, stderr: string): Array<LintResult> {
	const results = parse_results(stdout)

	if (results === undefined) throw new Error(`Invalid ESLint JSON output: ${stdout}\n${stderr}`)

	return results
}

function execution_failed<OptionsType extends Options>(result: Result<OptionsType>): boolean {
	const interrupted = [result.timedOut, result.isCanceled, result.isMaxBuffer, result.isTerminated]

	return result.failed && (result.exitCode !== 1 || interrupted.some(Boolean))
}

function execution_failure<OptionsType extends Options>(result: Result<OptionsType>): Error {
	const status = `ESLint execution failed (exit ${String(result.exitCode)}, timed out: ${String(result.timedOut)}, signal: ${result.signal ?? 'none'})`
	const diagnostic = [status, result.code, result.originalMessage, result.stderr]

	return new Error(diagnostic.filter(Boolean).join('\n'))
}

// The project's own eslint over the scope, in JSON. `reject: false` because eslint exits non-zero when
// it finds anything — which it will — and the JSON is on stdout regardless. Execution and JSON failures
// throw with their diagnostic intact.
async function run_eslint_json(
	files: ReadonlyArray<string>,
	root: string,
): Promise<Array<LintResult>> {
	const [bin = PNPM, ...command_arguments] = eslint_command(root, files)

	const result = await execa(bin, command_arguments, {
		cwd: root,
		env: eslint_heap.environment(),
		extendEnv: false,
		reject: false,
		stdout: 'pipe',
		stderr: 'pipe',
		// Import expansion can reach thousands of files, like the full verification suite.
		timeout: SUITE_TIMEOUT_MS,
	})

	if (execution_failed(result)) throw execution_failure(result)

	return execution_results(result.stdout, result.stderr)
}

function oxlint_result(
	{ code = '', filename, labels }: z.infer<typeof diagnostic_schema>,
	root: string,
): LintResult {
	const message = { ruleId: OXLINT_CODES.get(code), line: labels[0]?.span.line }

	return { filePath: path.resolve(root, filename), messages: [message] }
}

// Oxlint leaves no JSON when its configuration fails to load, so an unreadable report throws.
async function run_oxlint_json(
	files: ReadonlyArray<string>,
	root: string,
): Promise<Array<LintResult>> {
	const command = ['exec', 'oxlint', ...files, '--format=json', '--no-error-on-unmatched-pattern']
	const { output } = await buffered_process.run_buffered_direct(command, { cwd: root })
	const report = json_value.parse_with(output, oxlint_report_schema)

	if (report === undefined) throw new Error(`Invalid Oxlint JSON output: ${output}`)

	return report.diagnostics.map((diagnostic) => oxlint_result(diagnostic, root))
}

// Execution failures propagate instead of being flattened to an empty (and therefore clear) result. An
// empty file list is a clean answer without a run: Oxlint given no path lints the whole tree.
async function scan_categories(
	files: ReadonlyArray<string>,
	root: string,
): Promise<ReadonlyArray<CategoryResult>> {
	if (files.length === 0) return categorize([], root)
	const run_json = linter_choice.uses_oxlint(root) ? run_oxlint_json : run_eslint_json
	const results = await run_json(files, root)

	return categorize(results, root)
}

const refactor_lint = {
	categorize,
	parse_results,
	scan_categories,
	CATEGORIES,
	LOW,
}

export type { CategoryResult, Priority }
export { refactor_lint }
