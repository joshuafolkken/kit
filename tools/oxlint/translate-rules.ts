import { rule_names } from '#tools/oxlint/rule-names'

type RuleTable = Record<string, unknown>

// typescript-eslint extensions of a core rule: Oxlint's core rule already reads TypeScript.
const CORE_EXTENSIONS = new Set([
	'no-array-constructor',
	'no-magic-numbers',
	'no-restricted-imports',
	'no-shadow',
	'no-unused-vars',
	'no-use-before-define',
	'no-useless-constructor',
])

// Core rules run through `oxlint-plugin-eslint`: Oxlint has not ported them, or reports other lines
// (`id-length` counts type parameters and the parameter names inside a type).
const ESLINT_JS = new Set([
	'consistent-return',
	'id-length',
	'lines-between-class-members',
	'max-len',
	'no-dupe-args',
	'no-floating-decimal',
	'no-multiple-empty-lines',
	'no-octal',
	'no-octal-escape',
	'no-restricted-syntax',
	'padding-line-between-statements',
	'require-atomic-updates',
])

// Rules of `eslint/rules/` that stay off under Oxlint, one reason per group.
const OFF = new Set([
	// Not ported, and the unicorn JS plugin costs more than the rest of the run together.
	'unicorn/consistent-boolean-name',
	'unicorn/name-replacements',
	'unicorn/no-for-loop',
	'unicorn/prefer-switch',
	'unicorn/single-line-block-comment-style',
	// Ported without the option kit sets: it demands the hexadecimal case Prettier rewrites.
	'unicorn/number-literal-case',
	// Guess from the method name: a top-level zod `.catch()`, a `concat` or `slice` on a string.
	// `oxlint.config.ts` runs the promise rule from its own plugin, which skips the top level.
	'unicorn/prefer-set-has',
	'unicorn/prefer-spread',
	'unicorn/prefer-top-level-await',
	'promise/prefer-await-to-then',
])

const SONARJS_KEPT = new Set(rule_names.SONARJS_KEPT)

function is_off(name: string): boolean {
	return OFF.has(name) || (name.startsWith('sonarjs/') && !SONARJS_KEPT.has(name))
}

function oxlint_name(name: string): string {
	if (ESLINT_JS.has(name)) return `eslint-js/${name}`
	if (name.startsWith('import-x/')) return name.replace('import-x/', 'import/')
	if (!name.startsWith('@typescript-eslint/')) return name
	const bare = name.slice('@typescript-eslint/'.length)

	return CORE_EXTENSIONS.has(bare) ? bare : `typescript/${bare}`
}

function is_enabled(setting: unknown): boolean {
	return setting !== 'off'
}

// Nothing is on until listed, so a rule `eslint/rules/` switches off is left out: written as `off`,
// a core rule would switch off the typescript-eslint extension that shares its Oxlint name.
function translate(rules: RuleTable): RuleTable {
	return Object.fromEntries(
		Object.entries(rules)
			.filter(([name, setting]) => is_enabled(setting) && !is_off(name))
			.map(([name, setting]) => [oxlint_name(name), setting]),
	)
}

function switch_all(names: ReadonlyArray<string>, severity: 'error' | 'off'): RuleTable {
	return Object.fromEntries(names.map((name) => [name, severity]))
}

export const translate_rules = { translate, switch_all }
