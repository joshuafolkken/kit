import { buffered_process } from '#scripts/lib/buffered-process'
import { json_value } from '#scripts/lib/json-value'
import { z } from 'zod'
import type { LintRuleOptions } from './lint-rule-arguments'

// `josh lint:rule` where the project lints with Oxlint (`linter-choice.ts`): one read of the resolved
// configuration to check the rule's name, then one run with the rule at `error`.
//
// **The name is checked first because Oxlint answers 0 findings for a rule it does not run**: one it
// has not ported, one of a plugin that is off, or a JavaScript plugin's rule the configuration leaves
// out, which `--deny` cannot turn on. `--print-config` under the same `--deny` lists only what runs.
//
// The rule keeps the options the configuration gives it, and stays off in the files an override of
// that configuration turns it off for.

interface Violation {
	file: string
	line: number
	column: number
	message: string
}

type RuleAnswer = { violations: ReadonlyArray<Violation> } | { failure: string }

const CORE_PLUGIN = 'eslint'
// The names one plugin goes by: ESLint's, the resolved configuration's, and a finding's code.
const PLUGIN_NAMES: ReadonlyMap<string, string> = new Map([
	['@typescript-eslint', 'typescript'],
	['import-x', 'import'],
	['jsx_a11y', 'jsx-a11y'],
	['nextjs', 'next'],
	['react_perf', 'react-perf'],
])
const config_schema = z.object({ rules: z.record(z.string(), z.unknown()) })
const span_schema = z.object({ line: z.number(), column: z.number() })
const label_schema = z.object({ span: span_schema })
const diagnostic_schema = z.object({
	code: z.string().optional(),
	filename: z.string(),
	message: z.string(),
	labels: z.array(label_schema),
})
const report_schema = z.object({ diagnostics: z.array(diagnostic_schema) })

type Diagnostic = z.infer<typeof diagnostic_schema>

// One spelling for a rule, whichever of its names it came under.
function rule_key(name: string): string {
	const separator = name.lastIndexOf('/')
	const plugin = separator === -1 ? CORE_PLUGIN : name.slice(0, separator)

	return `${PLUGIN_NAMES.get(plugin) ?? plugin}/${name.slice(separator + 1)}`
}

// A finding's code reads `<plugin>(<rule>)`; a parse error carries none.
function code_key(code = ''): string {
	return rule_key(code.replace('(', '/').replace(')', ''))
}

function rule_arguments({ rule, config }: LintRuleOptions): ReadonlyArray<string> {
	return ['--deny', rule, ...(config === undefined ? [] : ['--config', config])]
}

async function oxlint(command_arguments: ReadonlyArray<string>, root: string): Promise<string> {
	const command = ['exec', 'oxlint', ...command_arguments]
	const { output } = await buffered_process.run_buffered_direct(command, { cwd: root })

	return output
}

// Why Oxlint would not answer for the rule, `undefined` when it runs it.
async function name_failure(options: LintRuleOptions, root: string): Promise<string | undefined> {
	const { rule } = options
	const output = await oxlint(['--print-config', ...rule_arguments(options)], root)
	const resolved = json_value.parse_with(output, config_schema)
	if (resolved === undefined) return `${output}\nlint:rule: oxlint could not read its configuration`
	const names = Object.keys(resolved.rules).map((name) => rule_key(name))
	if (names.includes(rule_key(rule))) return undefined

	return `lint:rule: Oxlint does not run the rule "${rule}" — it has no such rule, its plugin is off, or it is a jsPlugins rule the configuration leaves out. Use the name the Oxlint configuration gives it, and list a jsPlugins rule there first`
}

function to_violation({ filename, message, labels }: Diagnostic): Violation {
	const { line, column } = labels[0]?.span ?? { line: 1, column: 1 }

	return { file: filename, line, column, message }
}

async function answer(options: LintRuleOptions, root: string): Promise<RuleAnswer> {
	const failure = await name_failure(options, root)
	if (failure !== undefined) return { failure }
	const targets = options.paths ?? ['.']
	const output = await oxlint([...targets, ...rule_arguments(options), '--format=json'], root)
	const report = json_value.parse_with(output, report_schema)

	if (report === undefined) {
		return { failure: `${output}\nlint:rule: oxlint left no readable report` }
	}

	const key = rule_key(options.rule)
	const found = report.diagnostics.filter(({ code }) => code_key(code) === key)

	return { violations: found.map((diagnostic) => to_violation(diagnostic)) }
}

const lint_rule_oxlint = { answer }

export type { RuleAnswer, Violation }
export { lint_rule_oxlint }
