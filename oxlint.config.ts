import { defineConfig } from 'oxlint'
import { code_quality_rules, code_quality_test_rules } from './eslint/rules/code-quality.js'
import { JAPANESE_RATIONALE_DIRECTORY } from './eslint/rules/english-only-prose.js'
import { formatting_rules } from './eslint/rules/formatting.js'
import { import_rules } from './eslint/rules/import.js'
import { promise_rules } from './eslint/rules/promise.js'
import { sonarjs_rules } from './eslint/rules/sonarjs.js'
import {
	CENTRALIZED_TESTS_DIRECTORY_ENTRY,
	CENTRALIZED_TESTS_DIRECTORY_PATTERNS,
	extend_restricted_syntax,
	SPEC_FILENAME_ENTRY,
	SPEC_FILENAME_PATTERNS,
} from './eslint/rules/test-filename.js'
import {
	CLEAR_ALL_MOCKS_IN_BEFORE_EACH_ENTRY,
	MKDTEMP_SYNC_EXEMPT_FILES,
	TEST_HELPER_BAN_ENTRIES,
	TEST_HELPER_BAN_PATTERNS,
} from './eslint/rules/test-helper-bans.js'
import { typescript_rules } from './eslint/rules/typescript.js'
import { unicorn_rules } from './eslint/rules/unicorn.js'
import { rule_names } from './tools/oxlint/rule-names.ts'
import { translate_rules } from './tools/oxlint/translate-rules.ts'

const { translate, switch_all } = translate_rules
const TEST_FILES = ['**/*.test.ts', '**/*.e2e.ts']
const CONSOLE_FOR_TOOLS = ['error', { allow: ['warn', 'error', 'info'] }]

// The rule stays on everywhere else. Lines Oxlint reports and ESLint passes:
const LONE_DIFFERENCES = {
	'eslint/base.js': 'import/no-named-as-default-member',
	'scripts/gate/check-related.ts': 'unicorn/no-null',
	'scripts/lib/jq-filter.ts': 'unicorn/prefer-string-raw',
	'scripts/run/board/serve/run-board-serve-dom-fixture.ts': 'no-magic-numbers',
	'scripts/run/board/theme/run-board-theme-addon-load.test.ts': 'no-restricted-imports',
	'scripts/run/board/theme/run-board-theme-shapes.test.ts': 'unicorn/no-useless-spread',
	'scripts/run/wait/run-wait-cli.ts': 'typescript/prefer-optional-chain',
}
// Lines an `eslint-disable` comment already excuses, which names the rule without `eslint-js/`:
const UNREAD_DISABLES = {
	'scripts/lines/effective-limit.test.ts': 'eslint-js/no-restricted-syntax',
	'scripts/run/board/run-board-gather-loop.ts': 'eslint-js/require-atomic-updates',
	'scripts/run/board/run-board-live.ts': 'eslint-js/require-atomic-updates',
	'scripts/run/event/run-event-watch.ts': 'eslint-js/require-atomic-updates',
	'scripts/run/progress/run-progress-cli.ts': 'eslint-js/require-atomic-updates',
}

function restrict_syntax(...entries) {
	return translate(
		entries.reduce((rules, entry) => extend_restricted_syntax(rules, entry), code_quality_rules),
	)
}

export default defineConfig({
	options: { typeAware: true },
	plugins: ['eslint', 'typescript', 'unicorn', 'import', 'promise'],
	jsPlugins: [
		{ name: 'eslint-js', specifier: 'oxlint-plugin-eslint' },
		{ name: 'promise-js', specifier: 'eslint-plugin-promise' },
		{ name: 'sonarjs', specifier: 'eslint-plugin-sonarjs' },
		{ name: '@stylistic', specifier: '@stylistic/eslint-plugin' },
		{ name: 'kit', specifier: './tools/oxlint/kit-plugin.ts' },
	],
	categories: { correctness: 'off' },
	ignorePatterns: ['/templates/**', '**/.claude/worktrees/**', '/*.config.{ts,js,cjs,mjs}'],
	rules: {
		...switch_all(
			[
				...rule_names.ESLINT_PRESET,
				...rule_names.TYPESCRIPT_PRESET,
				...rule_names.TYPE_CHECKED,
				...rule_names.UNICORN_PRESET,
				...rule_names.PROMISE_PRESET,
				...rule_names.SONARJS_KEPT,
				...rule_names.KIT_OWN,
			],
			'error',
		),
		'typescript/ban-ts-comment': ['error', { minimumDescriptionLength: 10 }],
		'unicorn/no-process-exit': 'error',
		...translate({
			...typescript_rules,
			...code_quality_rules,
			...import_rules,
			...unicorn_rules,
			...sonarjs_rules,
			...promise_rules,
			...formatting_rules,
		}),
		// Oxlint rejects the options ESLint's versions take here.
		'unicorn/filename-case': ['error', { case: 'kebabCase' }],
		'unicorn/no-empty-file': 'error',
		// Without these options Oxlint reports a required `undefined` argument and a plain `NaN`.
		'unicorn/no-useless-undefined': ['error', { checkArguments: false }],
		'unicorn/prefer-number-properties': ['error', { checkNaN: false }],
		'promise-js/prefer-await-to-then': 'error',
		// Oxlint reads `ignorePackages` as the leading string only; inside the object it is ignored.
		'import/extensions': ['error', 'ignorePackages', import_rules['import/extensions'][1].pattern],
	},
	overrides: [
		{ files: ['**/*.d.ts'], rules: { 'import/no-default-export': 'off' } },
		{
			files: ['scripts/**/*.{ts,js}', 'tools/**/*.{ts,js}'],
			rules: {
				'unicorn/no-process-exit': 'off',
				'no-console': CONSOLE_FOR_TOOLS,
				'typescript/unbound-method': 'off',
			},
		},
		{
			files: TEST_FILES,
			rules: {
				...switch_all(rule_names.TYPE_CHECKED, 'off'),
				'typescript/no-deprecated': 'error',
				'typescript/no-floating-promises': 'error',
				'typescript/no-misused-promises': 'error',
				'no-magic-numbers': 'off',
				...code_quality_test_rules,
				'no-console': CONSOLE_FOR_TOOLS,
				'unicorn/no-useless-undefined': 'off',
				'init-declarations': 'off',
			},
		},
		{ files: ['eslint/**/*.ts', 'eslint/rules/**/*.js'], rules: { 'no-magic-numbers': 'off' } },
		{
			files: ['**/*.{js,mjs,cjs}'],
			rules: {
				...switch_all(rule_names.TYPE_CHECKED, 'off'),
				...switch_all(rule_names.JAVASCRIPT_ONLY, 'error'),
				'typescript/explicit-function-return-type': 'off',
				'typescript/explicit-module-boundary-types': 'off',
			},
		},
		{
			files: ['env/*.js', 'eslint/*.js', 'ports/*.js'],
			rules: {
				'eslint-js/no-restricted-syntax': 'off',
				'max-lines-per-function': 'off',
				'import/extensions': 'off',
			},
		},
		{ files: ['eslint/*.test.ts'], rules: { 'import/extensions': 'off' } },
		{ files: TEST_HELPER_BAN_PATTERNS, rules: restrict_syntax(...TEST_HELPER_BAN_ENTRIES) },
		{
			files: MKDTEMP_SYNC_EXEMPT_FILES,
			rules: restrict_syntax(CLEAR_ALL_MOCKS_IN_BEFORE_EACH_ENTRY),
		},
		{ files: SPEC_FILENAME_PATTERNS, rules: restrict_syntax(SPEC_FILENAME_ENTRY) },
		{
			files: CENTRALIZED_TESTS_DIRECTORY_PATTERNS,
			rules: restrict_syntax(CENTRALIZED_TESTS_DIRECTORY_ENTRY),
		},
		{ files: [`${JAPANESE_RATIONALE_DIRECTORY}**`], rules: { 'kit/english-only-prose': 'off' } },
		...Object.entries({ ...LONE_DIFFERENCES, ...UNREAD_DISABLES }).map(([file, rule]) => ({
			files: [file],
			rules: { [rule]: 'off' },
		})),
	],
})
