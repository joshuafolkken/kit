import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { PROJECT_ROOT } from '#scripts/init/init-paths'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it } from 'vitest'
import { gate_labels } from './gate-labels'
import { verification_inputs } from './verification-inputs'

// joshuafolkken/kit#4495: each verification's inputs are declared once, and every reuse answers from
// the declaration — the configurations it cannot narrow past, and the fingerprint of its tools and
// environment.

const make_directory = temporary_directory()
const PACKAGE_JSON = 'package.json'
const SOURCE_FILE = 'scripts/thing.ts'
const NODE_ENV = 'NODE_ENV'
const TEST_ENV = 'test'
const BEHAVIOR_LABEL = 'behavior'
const ESLINT_CONFIG = 'eslint.config.js'
const ESLINT_BASE = 'eslint/base.js'
const WIRED_MODULE = 'eslint/rules/wired.js'
const WIRED_SPECIFIER = './eslint/rules/wired.js'
const PENDING_MODULE = 'eslint/rules/pending.js'
const PLUGIN_RULE = 'eslint/rules/plugin-rule.js'
const OXLINT_CONFIG = 'oxlint.config.ts'
const OXLINT_PLUGIN = 'tools/oxlint/kit-plugin.ts'
const OXLINT_PLUGIN_TEST = 'tools/oxlint/kit-plugin.test.ts'
const PACKAGE_IMPORT = '#rule'
const PACKAGE_EXPORT = './rule'
const README = 'README.md'
const CSPELL_CONFIG = 'cspell.config.yaml'

describe('verification_inputs.configures', () => {
	it.each([
		PACKAGE_JSON,
		'pnpm-lock.yaml',
		'.npmrc',
		'.editorconfig',
		'.gitignore',
		'.prettierignore',
		'.prettierrc.json',
		'packages/app/package.json',
	])('reads %j as a configuration of every declared check', (relative) => {
		for (const label of verification_inputs.DECLARED_LABELS) {
			expect(verification_inputs.configures(label, [relative])).toBe(true)
		}
	})

	it.each([SOURCE_FILE, README, CSPELL_CONFIG])('leaves %j out', (relative) => {
		for (const label of verification_inputs.DECLARED_LABELS) {
			expect(verification_inputs.configures(label, [relative])).toBe(false)
		}
	})

	it.each([ESLINT_BASE, ESLINT_CONFIG, 'prettier.config.js', 'tsconfig.json'])(
		'reads %j as a lint configuration',
		(relative) => {
			expect(verification_inputs.configures(gate_labels.LINT_LABEL, [relative])).toBe(true)
		},
	)

	it('reads a vitest configuration as the unit step’s alone', () => {
		const relatives = ['vitest.config.ts']

		expect(verification_inputs.configures(gate_labels.UNIT_LABEL, relatives)).toBe(true)
		expect(verification_inputs.configures(gate_labels.LINT_LABEL, relatives)).toBe(false)
	})

	it('answers true for an undeclared check, which no narrowing reads past', () => {
		expect(verification_inputs.configures(BEHAVIOR_LABEL, [SOURCE_FILE])).toBe(true)
	})
})

// joshuafolkken/kit#5380: a rule module the eslint config does not import yet changes no lint result,
// so a change to it alone must not switch `lint --changed` to the whole tree.
function write_project(config_source = "import './eslint/base.js'\n"): string {
	const root = make_directory('kit-lint-config-reach-')

	mkdirSync(path.join(root, 'eslint', 'rules'), { recursive: true })
	writeFileSync(path.join(root, ESLINT_CONFIG), config_source)
	writeFileSync(path.join(root, 'eslint', 'base.js'), "export * from './rules/wired.js'\n")
	writeFileSync(path.join(root, 'eslint', 'rules', 'wired.js'), '')
	writeFileSync(path.join(root, 'eslint', 'rules', PACKAGE_JSON), '{"main":"wired.js"}')
	writeFileSync(path.join(root, 'eslint', 'rules', 'pending.js'), '')

	return root
}

describe('verification_inputs.configures for the eslint config modules', () => {
	it('leaves the tests beside the eslint rules out of the lint configuration', () => {
		const relatives = ['eslint/config-fingerprint.test.ts']

		expect(verification_inputs.configures(gate_labels.LINT_LABEL, relatives)).toBe(false)
	})

	it.each([ESLINT_BASE, WIRED_MODULE])(
		'reads %j, which the config imports, as a lint configuration',
		(relative) => {
			const root = write_project()

			expect(verification_inputs.configures(gate_labels.LINT_LABEL, [relative], root)).toBe(true)
		},
	)

	it('leaves a rule module the config does not import yet out', () => {
		const root = write_project()
		const relatives = [PENDING_MODULE]

		expect(verification_inputs.configures(gate_labels.LINT_LABEL, relatives, root)).toBe(false)
	})
})

// A project linted by Oxlint alone. The config names its plugin by a path string, so the rule that only
// the plugin imports is on no import chain from the config.
function write_oxlint_project(): string {
	const root = make_directory('kit-oxlint-config-reach-')

	mkdirSync(path.join(root, 'eslint', 'rules'), { recursive: true })
	mkdirSync(path.join(root, 'tools', 'oxlint'), { recursive: true })
	writeFileSync(path.join(root, OXLINT_CONFIG), `import '${WIRED_SPECIFIER}'\n`)
	writeFileSync(path.join(root, WIRED_MODULE), '')
	writeFileSync(path.join(root, PLUGIN_RULE), '')
	writeFileSync(path.join(root, PENDING_MODULE), '')
	writeFileSync(path.join(root, OXLINT_PLUGIN), "import '../../eslint/rules/plugin-rule.js'\n")
	writeFileSync(path.join(root, OXLINT_PLUGIN_TEST), '')

	return root
}

describe('verification_inputs.configures for the Oxlint config modules', () => {
	it.each([OXLINT_CONFIG, OXLINT_PLUGIN, WIRED_MODULE, PLUGIN_RULE])(
		'reads %j, which Oxlint loads, as a lint configuration',
		(relative) => {
			const root = write_oxlint_project()

			expect(verification_inputs.configures(gate_labels.LINT_LABEL, [relative], root)).toBe(true)
		},
	)

	it.each([PENDING_MODULE, OXLINT_PLUGIN_TEST])(
		'leaves %j, which Oxlint never loads, out',
		(relative) => {
			const root = write_oxlint_project()

			expect(verification_inputs.configures(gate_labels.LINT_LABEL, [relative], root)).toBe(false)
		},
	)
})

describe('verification_inputs.configures for local import forms', () => {
	it.each([
		'await import(`./eslint/rules/wired.js`)\n',
		"require('./eslint/rules')\n",
		"import '#rule'\n",
		"import 'lint-fixture/rule'\n",
	])('reads the rule loaded through %j as configuration', (entry) => {
		const root = write_project(entry)

		writeFileSync(
			path.join(root, PACKAGE_JSON),
			JSON.stringify({
				name: 'lint-fixture',
				imports: { [PACKAGE_IMPORT]: { import: WIRED_SPECIFIER } },
				exports: { [PACKAGE_EXPORT]: { import: WIRED_SPECIFIER } },
			}),
		)
		expect(verification_inputs.configures(gate_labels.LINT_LABEL, [WIRED_MODULE], root)).toBe(true)
	})
})

describe('verification_inputs.declaration_of', () => {
	it('declares the scoped checks and cspell, and leaves behavior undeclared', () => {
		expect(verification_inputs.is_declared(gate_labels.LINT_LABEL)).toBe(true)
		expect(verification_inputs.is_declared(gate_labels.SPELL_CHECK_LABEL)).toBe(true)
		expect(verification_inputs.is_declared(gate_labels.UNIT_LABEL)).toBe(true)
		expect(verification_inputs.is_declared(BEHAVIOR_LABEL)).toBe(false)
	})

	it('declares the run-time read record as the unit step’s inputs alone', () => {
		expect(verification_inputs.declaration_of(gate_labels.UNIT_LABEL)?.reads).toBe('recorded')
		expect(verification_inputs.declaration_of(gate_labels.LINT_LABEL)?.reads).toBe('matched')
	})
})

async function is_eslint_input(relative: string): Promise<boolean | undefined> {
	const is_input = verification_inputs.declaration_of(gate_labels.ESLINT_LABEL)?.is_input

	return await is_input?.(relative, async () => false)
}

describe('verification_inputs.declaration_of eslint', () => {
	it('counts the paths the repository eslint lints as its inputs', async () => {
		await expect(is_eslint_input(SOURCE_FILE)).resolves.toBe(true)
		await expect(is_eslint_input(ESLINT_BASE)).resolves.toBe(true)
		await expect(is_eslint_input('tools/josh/thing.mjs')).resolves.toBe(true)
	})

	it('leaves out the paths it applies no configuration to', async () => {
		await expect(is_eslint_input(README)).resolves.toBe(false)
		await expect(is_eslint_input(PACKAGE_JSON)).resolves.toBe(false)
		await expect(is_eslint_input(CSPELL_CONFIG)).resolves.toBe(false)
	})
})

function install(root: string, tool: string, version: string): void {
	const directory = path.join(root, 'node_modules', tool)

	mkdirSync(directory, { recursive: true })
	writeFileSync(path.join(directory, PACKAGE_JSON), JSON.stringify({ version }))
}

describe('verification_inputs.fingerprint', () => {
	let root = ''

	beforeEach(() => {
		root = make_directory('verification-inputs-')
		install(root, 'typescript', '5.0.0')
	})

	function of(label: string, environment: Record<string, string> = {}): string {
		return verification_inputs.fingerprint([label], { root, environment })
	}

	it('moves when a declared tool is reinstalled at another version', () => {
		const before = of(gate_labels.TYPE_CHECK_LABEL)

		install(root, 'typescript', '5.1.0')

		expect(of(gate_labels.TYPE_CHECK_LABEL)).not.toBe(before)
	})

	it('moves when a declared environment variable changes', () => {
		const before = of(gate_labels.TYPE_CHECK_LABEL)

		expect(of(gate_labels.TYPE_CHECK_LABEL, { [NODE_ENV]: TEST_ENV })).not.toBe(before)
	})

	it('stays put while only an undeclared environment variable or tool moves', () => {
		const before = of(gate_labels.TYPE_CHECK_LABEL)

		install(root, 'vitest', '3.0.0')

		expect(of(gate_labels.TYPE_CHECK_LABEL, { TZ: 'UTC' })).toBe(before)
		// joshuafolkken/kit#8684: the unit projects pin TZ, so an outer zone no longer moves the unit check.
		expect(of(gate_labels.UNIT_LABEL, { TZ: 'UTC' })).toBe(of(gate_labels.UNIT_LABEL))
	})

	it('answers the whole gate from the union of every declaration', () => {
		const labels = verification_inputs.DECLARED_LABELS
		const before = verification_inputs.fingerprint(labels, { root, environment: {} })

		install(root, 'vitest', '3.0.0')

		expect(verification_inputs.fingerprint(labels, { root, environment: {} })).not.toBe(before)
	})
})

describe('verification_inputs.fingerprint for the linters', () => {
	it.each(['eslint', 'oxlint', 'oxlint-plugin-eslint', 'oxlint-tsgolint'])(
		'moves the lint fingerprint when %s is installed at another version',
		(tool) => {
			const root = make_directory('verification-inputs-linter-')
			const labels = [gate_labels.LINT_LABEL]

			install(root, tool, '1.0.0')
			const before = verification_inputs.fingerprint(labels, { root, environment: {} })

			install(root, tool, '1.1.0')

			expect(verification_inputs.fingerprint(labels, { root, environment: {} })).not.toBe(before)
		},
	)
})

// The scanners read the compiler API from its own package; `tsc` and ESLint read `typescript`.
const COMPILER_API = '@typescript/typescript6'

function is_moved_by_compiler_api(label: string): boolean {
	const root = make_directory('verification-inputs-compiler-api-')

	install(root, COMPILER_API, '6.0.0')
	const before = verification_inputs.fingerprint([label], { root, environment: {} })

	install(root, COMPILER_API, '6.0.1')

	return verification_inputs.fingerprint([label], { root, environment: {} }) !== before
}

describe('verification_inputs.fingerprint for the compiler API package', () => {
	it.each([
		gate_labels.LINT_LABEL,
		gate_labels.EXPORTS_LABEL,
		gate_labels.STRUCTURAL_LABEL,
		gate_labels.GUARD_TESTS_LABEL,
		gate_labels.UNIT_LABEL,
	])('moves the %s fingerprint', (label) => {
		expect(is_moved_by_compiler_api(label)).toBe(true)
	})

	it.each([gate_labels.TYPE_CHECK_LABEL, gate_labels.ESLINT_LABEL, gate_labels.METRICS_LABEL])(
		'leaves the %s fingerprint',
		(label) => {
			expect(is_moved_by_compiler_api(label)).toBe(false)
		},
	)
})

describe('verification_inputs.fingerprint defaults', () => {
	it.each([undefined, { root: undefined, environment: undefined }])(
		'uses the project root and process environment with default options %j',
		(options) => {
			const labels = [gate_labels.TYPE_CHECK_LABEL]

			expect(verification_inputs.fingerprint(labels, options)).toBe(
				verification_inputs.fingerprint(labels, { root: PROJECT_ROOT, environment: process.env }),
			)
		},
	)

	it('inherits the process environment when only the root is supplied', () => {
		const labels = [gate_labels.TYPE_CHECK_LABEL]
		const root = make_directory('verification-input-defaults-')

		expect(verification_inputs.fingerprint(labels, { root })).toBe(
			verification_inputs.fingerprint(labels, { root, environment: process.env }),
		)
	})
})
