import path from 'node:path'
import { buffered_process } from '#scripts/lib/buffered-process'
import { json_value } from '#scripts/lib/json-value'
import { linter_choice } from '#scripts/lint/linter-choice'
import { project_eslint, type ConfigResolver } from '#scripts/lint/project-eslint'
import { z } from 'zod'

// Resolves the `max-lines` entry the project's own eslint applies, so `pnpm josh lines` explains its
// count against the limit the gate enforces — in a consumer whose `eslint.config.js` overrides the
// rule after `create_base_config`, kit's own entry would describe a different limit.
//
// **The limit is asked of the configuration the gate actually applies, per file.** A flat
// config block can key an override on a `files` pattern, so "the project's limit" is not one number: a
// consumer that raises `max-lines` for generated code and leaves it alone elsewhere enforces two, and a
// report that picked either would be wrong about the other set.
//
// **The counting options travel with it, and that is not a widening of the subject.** `skipBlankLines`
// and `skipComments` decide what a code line *is*, and taking them from kit while taking the count from
// the consumer's eslint would mismatch the two the same way. Both come from the same
// resolved entry, so there is one source rather than two that can disagree.
//
// **This is the resolution `eslint --print-config` performs, not a second linter.** `line-budget.ts`
// refuses eslint's in-process linting API because it counts a file beginning with `#!` one line lower
// than the CLI does — and that objection is about *counting*, which nothing here does. Keeping the CLI
// for this would cost one process per path, because `--print-config` takes a single file, and one
// process per path is the one cost `line-budget.ts` is written to avoid.
//
// **The eslint that is loaded is the project's own**, resolved upward from the project root exactly as
// the CLI shim is — so a consumer's report is calculated by the consumer's eslint against the
// consumer's config, never by whichever copy happens to sit beside this file (`project-eslint.ts`).

const MAX_LINES_RULE = 'max-lines'
// A rule turned off enforces nothing, so there is no limit to report and no headroom to subtract from.
// Both spellings occur: `calculateConfigForFile` normalizes severity to a number, but a config read by
// some other route can still carry the word.
const SEVERITY_OFF = 0
const SEVERITY_OFF_NAME = 'off'

// Exactly the object `line-budget.ts` hands back to eslint as `--rule`, `max` apart. Read through a
// schema for the same reason the probe's own entry is: the options are forwarded to eslint, so a shape
// that drifted would otherwise arrive at the probe as a silently different counting method.
const options_schema = z.looseObject({ max: z.number().int().positive() })
// **The rule takes a bare integer too, and refusing that spelling is the same defect wearing a third
// face.** eslint's own schema for `max-lines` is `oneOf: [integer, object]`, so a consumer may write
// `['error', 200]`; and because the rule declares `defaultOptions: [300]`, a bare `'max-lines': 'error'`
// resolves to `[2, 300]` before it reaches here — eslint fills its own default in, which is why no
// number is written into this file. Read only the object form and both of those report "no limit" for a
// file the gate fails at 200 or 301 lines.
const max_schema = z.number().int().positive()
const severity_schema = z.union([z.number(), z.string()])
const entry_schema = z.tuple([severity_schema, z.union([max_schema, options_schema])])
const config_schema = z.object({ rules: z.record(z.string(), z.unknown()).optional() })

// The integer spelling carries no skip options, and `max-lines` reads them as `option && option.skip…`
// — so it counts every physical line. Filling in kit's `skipBlankLines` / `skipComments` here instead
// would forward this package's counting method to a project that asked for none of it.
const INTEGER_SKIPS = { skipBlankLines: false, skipComments: false }

type LineRuleOptions = z.infer<typeof options_schema>
type LimitEntry = [string, LineRuleOptions]

// How `oxlint --print-config` spells a rule that is off, and the limit Oxlint applies to a rule that
// names none; it leaves that default out of the printed entry.
const OXLINT_OFF = 'allow'
const OXLINT_DEFAULT_MAX = 300
const oxlint_option_schema = z
	.union([max_schema, options_schema.extend({ max: max_schema.default(OXLINT_DEFAULT_MAX) })])
	.default(OXLINT_DEFAULT_MAX)
const rules_schema = z.record(z.string(), z.unknown())
const override_schema = z.object({
	files: z.array(z.string()),
	excludeFiles: z.array(z.string()).nullish(),
	rules: rules_schema.nullish(),
})
const oxlint_config_schema = z.object({
	rules: rules_schema,
	overrides: z.array(override_schema).default([]),
})

type OxlintOverride = z.infer<typeof override_schema>
type OxlintConfig = z.infer<typeof oxlint_config_schema>

function is_off(severity: number | string): boolean {
	return severity === SEVERITY_OFF || severity === SEVERITY_OFF_NAME
}

function normalized(option: number | LineRuleOptions): LineRuleOptions {
	return typeof option === 'number' ? { max: option, ...INTEGER_SKIPS } : option
}

// A configuration that names no `max-lines`, one that names it with no options, and one that turns it
// off are all the same answer here — this project enforces no line limit on this path — and the caller
// reports the count without a budget rather than inventing a number to subtract it from.
function options_in(config: unknown): LineRuleOptions | undefined {
	const rules = config_schema.safeParse(config).data?.rules ?? {}
	const entry = entry_schema.safeParse(rules[MAX_LINES_RULE])

	if (!entry.success) return undefined

	const [severity, option] = entry.data

	return is_off(severity) ? undefined : normalized(option)
}

// The entries `rules` tables give the rule, base first: the last severity decides whether it runs, and
// a bare severity keeps the options an earlier entry set, as Oxlint applies them.
function oxlint_options(entries: ReadonlyArray<unknown>): LineRuleOptions | undefined {
	const spelled = entries.map((entry): Array<unknown> => (Array.isArray(entry) ? entry : [entry]))
	const severity: unknown = spelled.at(-1)?.[0]
	if (severity === undefined || severity === OXLINT_OFF) return undefined
	const option: unknown = spelled.findLast((entry) => entry.length > 1)?.[1]

	return normalized(oxlint_option_schema.parse(option))
}

function is_matched(relative_path: string, globs: ReadonlyArray<string>): boolean {
	return globs.some((glob) => path.matchesGlob(relative_path, glob))
}

function is_overridden(override: OxlintOverride, relative_path: string): boolean {
	return (
		is_matched(relative_path, override.files) &&
		!is_matched(relative_path, override.excludeFiles ?? [])
	)
}

function oxlint_entry(
	{ rules, overrides }: OxlintConfig,
	file_path: string,
	project_root: string,
): ReadonlyArray<LimitEntry> {
	const relative_path = path.relative(project_root, path.resolve(file_path))
	const applied = overrides.filter((override) => is_overridden(override, relative_path))
	const entries = [rules, ...applied.map((override) => override.rules ?? {})]
		.map((table) => table[MAX_LINES_RULE])
		.filter((entry) => entry !== undefined)
	const options = oxlint_options(entries)

	return options === undefined ? [] : [[path.resolve(file_path), options]]
}

// `oxlint --print-config` resolves the configuration once for the whole project and prints every
// override with its globs spelled out, so each file's limit is read from that one answer. One that
// cannot be read throws: "no limit" would describe a limit nobody read.
async function oxlint_options_for(
	file_paths: ReadonlyArray<string>,
	project_root: string,
): Promise<ReadonlyMap<string, LineRuleOptions>> {
	const command = ['exec', 'oxlint', '--print-config']
	const { output } = await buffered_process.run_buffered_direct(command, { cwd: project_root })
	const config = json_value.parse_with(output, oxlint_config_schema)
	if (config === undefined) throw new Error(`Oxlint could not read its configuration: ${output}`)

	return new Map(file_paths.flatMap((file) => oxlint_entry(config, file, project_root)))
}

async function entry_for(
	resolver: ConfigResolver,
	file_path: string,
): Promise<LimitEntry | undefined> {
	try {
		const options = options_in(await resolver.calculateConfigForFile(file_path))

		return options === undefined ? undefined : [path.resolve(file_path), options]
	} catch {
		return undefined
	}
}

// A project whose eslint cannot be loaded answers "no limit" rather than kit's number: falling back to
// kit's is precisely the defect this file exists to remove, and it would be silent.
//
// One resolver for the whole call: the configuration is loaded and cached once, and every path after
// the first is a lookup rather than a load. That is what makes a per-file limit affordable at all.
// Keyed by the absolute path, so the caller's spelling of a path does not have to match.
//
// `config_file` names the ESLint configuration to ask instead of the one `project_root` holds, with
// `project_root` still the directory its `files` patterns are matched from.
async function eslint_options_for(
	file_paths: ReadonlyArray<string>,
	project_root: string,
	config_file?: string,
): Promise<ReadonlyMap<string, LineRuleOptions>> {
	const found = new Map<string, LineRuleOptions>()
	const resolver = await project_eslint.resolver_for(project_root, config_file)

	if (resolver === undefined) return found

	const entries = await Promise.all(
		file_paths.map(async (file_path) => await entry_for(resolver, file_path)),
	)
	const resolved = entries.filter((entry) => entry !== undefined)

	for (const [file_path, options] of resolved) found.set(file_path, options)

	return found
}

// The limits of the linter the project's gate runs (`linter-choice.ts`).
async function options_for(
	file_paths: ReadonlyArray<string>,
	project_root: string,
	config_file?: string,
): Promise<ReadonlyMap<string, LineRuleOptions>> {
	if (file_paths.length === 0) return new Map()

	return config_file === undefined && linter_choice.uses_oxlint(project_root)
		? await oxlint_options_for(file_paths, project_root)
		: await eslint_options_for(file_paths, project_root, config_file)
}

const effective_limit = {
	options_for,
	options_in,
}

export { effective_limit }
export type { LineRuleOptions }
