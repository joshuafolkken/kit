import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// The config of the gate's second, untyped eslint pass (`scripts/lint/lint-parallel.ts`): the
// project's own config with every rule but one taken out, because the typed pass has already run the
// rest. A wrapper rather than a switch inside `create_base_config`, whose callers append blocks of
// their own after it.
const STRING_RAW_RULE = 'unicorn/prefer-string-raw'

// ESLint's own lookup order.
const CONFIG_FILE_NAMES = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map(
	(extension) => `eslint.config.${extension}`,
)

function only_string_raw(block) {
	if (block.rules === undefined) return block
	const kept = Object.entries(block.rules).filter(([rule]) => rule === STRING_RAW_RULE)

	return { ...block, rules: Object.fromEntries(kept) }
}

// A disable comment for a rule taken out has nothing left to suppress, so none is reported as unused.
function narrow(config) {
	return [
		...[config].flat(Infinity).map((block) => only_string_raw(block)),
		{ linterOptions: { reportUnusedDisableDirectives: 'off' } },
	]
}

async function load(directory) {
	const file = CONFIG_FILE_NAMES.map((name) => path.join(directory, name)).find((candidate) =>
		existsSync(candidate),
	)
	if (file === undefined) throw new Error(`No eslint.config file in ${directory}`)
	const { default: config } = await import(pathToFileURL(file).href)

	return narrow(await config)
}

// eslint-disable-next-line import/no-default-export -- ESLint reads a config file's default export
export default await load(process.cwd())
