import { pathToFileURL } from 'node:url'
import { plain_config_file } from './plain-config-file.js'

// The config of the gate's second, untyped eslint pass (`scripts/lint/lint-parallel.ts`): the
// project's own config with every rule but one taken out, because the typed pass has already run the
// rest. A wrapper rather than a switch inside `create_base_config`, whose callers append blocks of
// their own after it.
const STRING_RAW_RULE = 'unicorn/prefer-string-raw'

// Rules that report nothing of their own: the Svelte and Vue processors read a template's
// `eslint-disable` comments through them, so without them a suppressed finding comes back.
// Kept by severity alone: their options can have them report the comments left with nothing to suppress.
const DIRECTIVE_RULES = new Set([
	'svelte/comment-directive',
	'svelte/system',
	'vue/comment-directive',
])

function kept_entries([rule, setting]) {
	if (rule === STRING_RAW_RULE) return [[rule, setting]]
	if (DIRECTIVE_RULES.has(rule)) return [[rule, [setting].flat()[0]]]

	return []
}

function only_kept_rules(block) {
	if (block.rules === undefined) return block
	const kept = Object.entries(block.rules).flatMap((entry) => kept_entries(entry))

	return { ...block, rules: Object.fromEntries(kept) }
}

// A disable comment for a rule taken out has nothing left to suppress, so none is reported as unused.
function narrow(config) {
	return [
		...[config].flat(Infinity).map((block) => only_kept_rules(block)),
		{ linterOptions: { reportUnusedDisableDirectives: 'off' } },
	]
}

async function load(directory) {
	const file = plain_config_file.locate(directory)
	if (file === undefined) throw new Error(`No eslint.config file in ${directory}`)
	const { default: config } = await import(pathToFileURL(file).href)

	return narrow(await config)
}

// eslint-disable-next-line import/no-default-export -- ESLint reads a config file's default export
export default await load(process.cwd())
