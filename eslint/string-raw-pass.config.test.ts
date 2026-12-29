import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { temporary_directory } from '#tools/test/temporary-directory'
import { write_file } from '#tools/test/write-file'
import { ESLint } from 'eslint'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { untyped_environment } from './untyped-environment.js'

// joshuafolkken/kit#10094: the gate's untyped eslint pass runs `unicorn/prefer-string-raw` alone,
// over a project config that sets the shared config's rules and some of its own.
vi.setConfig({ testTimeout: 60_000 })

const STRING_RAW_RULE = 'unicorn/prefer-string-raw'
const WRAPPER = fileURLToPath(new URL('string-raw-pass.config.js', import.meta.url))
const BASE_URL = pathToFileURL(path.join(path.dirname(WRAPPER), 'base.js')).href
const PROBE = 'probe.ts'
const make_directory = temporary_directory('suite')
const root = make_directory('eslint-string-raw-')

write_file(root, '.gitignore', '')
write_file(root, 'package.json', JSON.stringify({ type: 'module' }))
write_file(
	root,
	'tsconfig.json',
	JSON.stringify({ compilerOptions: { strict: true }, include: ['**/*.ts'] }),
)
write_file(
	root,
	'eslint.config.js',
	[
		`import { create_base_config } from ${JSON.stringify(BASE_URL)}`,
		'export default [',
		'\t...create_base_config({',
		"\t\tgitignore_path: new URL('.gitignore', import.meta.url),",
		'\t\ttsconfig_root_dir: import.meta.dirname,',
		'\t}),',
		"\t{ linterOptions: { reportUnusedDisableDirectives: 'error' }, rules: { 'no-console': 'error' } },",
		']',
		'',
	].join('\n'),
)

// Without `overrideConfigFile` ESLint loads the project's own config, as `eslint_d` does.
function create_linter(config_file?: string): ESLint {
	vi.stubEnv(untyped_environment.ENVIRONMENT_VARIABLE, '1')
	vi.spyOn(process, 'cwd').mockReturnValue(root)

	return new ESLint({
		cwd: root,
		...(config_file !== undefined && { overrideConfigFile: config_file }),
	})
}

async function enabled_rules(linter: ESLint): Promise<ReadonlyArray<string>> {
	const config = await linter.calculateConfigForFile(path.join(root, PROBE))

	return Object.entries(config?.rules ?? {})
		.filter(([, entry]) => ![0, 'off'].includes([entry].flat()[0] as number | string))
		.map(([rule]) => rule)
}

type RuleId = ESLint.LintResult['messages'][number]['ruleId']

async function reported_rules(code: string): Promise<ReadonlyArray<RuleId>> {
	const results = await create_linter(WRAPPER).lintText(code, {
		filePath: path.join(root, PROBE),
	})

	return results.flatMap(({ messages }) => messages.map(({ ruleId }) => ruleId))
}

afterEach(() => {
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
})

describe('string-raw-pass config', () => {
	it('enables unicorn/prefer-string-raw alone', async () => {
		await expect(enabled_rules(create_linter(WRAPPER))).resolves.toEqual([STRING_RAW_RULE])
	})

	it('reports the escaped backslash only the untyped rule sees, and nothing else', async () => {
		const code = String.raw`const SEPARATOR = 'a\\b'; console.log(SEPARATOR)`

		await expect(reported_rules(code)).resolves.toEqual([STRING_RAW_RULE])
	})

	it('passes a disable comment written for another rule', async () => {
		const code = '// eslint-disable-next-line no-console -- a probe\nconsole.log(1)\n'

		await expect(reported_rules(code)).resolves.toEqual([])
	})

	it('leaves the untyped config eslint_d loads with its other rules', async () => {
		const rules = await enabled_rules(create_linter())

		expect(rules).toEqual(expect.arrayContaining([STRING_RAW_RULE, 'no-console', 'prefer-const']))
	})
})

describe('string-raw-pass config, by project directory', () => {
	it('keeps the rules a template’s disable comments are read through', async () => {
		const directory = make_directory('eslint-string-raw-directives-')
		const directives = { 'svelte/comment-directive': 'error', 'svelte/system': 'error' }
		const with_options = ['error', { reportUnusedDisableDirectives: true }]
		const rules = { ...directives, 'vue/comment-directive': with_options, 'no-console': 'error' }

		write_file(
			directory,
			'eslint.config.mjs',
			`export default [{ rules: ${JSON.stringify(rules)} }]`,
		)
		vi.spyOn(process, 'cwd').mockReturnValue(directory)
		vi.resetModules()

		const { default: config } = await import('./string-raw-pass.config.js')

		expect(config[0]).toEqual({ rules: { ...directives, 'vue/comment-directive': 'error' } })
	})

	it('names the directory that holds no eslint config', async () => {
		vi.resetModules()
		const directory = make_directory('eslint-string-raw-none-')

		vi.spyOn(process, 'cwd').mockReturnValue(directory)

		await expect(import('./string-raw-pass.config.js')).rejects.toThrow(
			`No eslint.config file in ${directory}`,
		)
	})
})
