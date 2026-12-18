import { LINT_RULE_WORKERS } from '#scripts/josh/josh-command-types'

// `josh lint:rule`'s arguments, apart from the run so the command table reads them without loading
// eslint's runner: the workers a run takes follow its `--paths`, and its claim on the machine follows its
// workers (joshuafolkken/kit#9854).

const PATHS_FLAG = '--paths'

type OptionKey = 'config' | 'output'

const OPTION_KEYS: Readonly<Partial<Record<string, OptionKey>>> = {
	'--config': 'config',
	'--output': 'output',
}

interface ParsedOptions {
	config?: string | undefined
	output?: string | undefined
	paths?: ReadonlyArray<string> | undefined
}

interface LintRuleOptions extends ParsedOptions {
	rule: string
}

// Each flag with the values that follow it, so `--paths` takes every path a shell glob expands to.
function option_groups(rest: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> {
	const groups: Array<Array<string>> = []

	for (const token of rest) {
		const current = groups.at(-1)
		if (current === undefined || token.startsWith('-')) groups.push([token])
		else current.push(token)
	}

	return groups
}

function add_paths(options: ParsedOptions, values: ReadonlyArray<string>): boolean {
	if (values.length === 0) return false
	options.paths = [...(options.paths ?? []), ...values]

	return true
}

// `--config` and `--output` take exactly one value.
function set_option(options: ParsedOptions, flag: string, values: ReadonlyArray<string>): boolean {
	const key = OPTION_KEYS[flag]
	const [value, ...extra] = values
	if (key === undefined || value === undefined || extra.length > 0) return false
	options[key] = value

	return true
}

function apply_group(options: ParsedOptions, group: ReadonlyArray<string>): boolean {
	const [flag = '', ...values] = group

	return flag === PATHS_FLAG ? add_paths(options, values) : set_option(options, flag, values)
}

function parse_options(rest: ReadonlyArray<string>): ParsedOptions | undefined {
	const options: ParsedOptions = {}
	const is_applied = option_groups(rest).every((group) => apply_group(options, group))

	return is_applied ? options : undefined
}

function parse_arguments(command_arguments: ReadonlyArray<string>): LintRuleOptions | undefined {
	const [rule, ...rest] = command_arguments
	if (rule === undefined || rule.startsWith('-')) return undefined
	const options = parse_options(rest)

	return options === undefined ? undefined : { rule, ...options }
}

// **A `--paths` run takes no more workers than it names paths**: eslint's `--concurrency` and the claim
// `josh-commands-lint.ts` declares both read this, so one file claims one worker's memory, not the
// whole-tree run's two — which no machine under the whole-tree peak twice over could ever admit.
function workers(options: ParsedOptions | undefined): number {
	const paths = options?.paths

	return paths === undefined ? LINT_RULE_WORKERS : Math.min(paths.length, LINT_RULE_WORKERS)
}

function argument_workers(command_arguments: ReadonlyArray<string>): number {
	return workers(parse_arguments(command_arguments))
}

const lint_rule_arguments = { argument_workers, parse_arguments, workers }

export type { LintRuleOptions }
export { lint_rule_arguments }
