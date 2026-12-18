import { fileURLToPath } from 'node:url'
import { create_base_config } from './eslint/base.js'
import { code_quality_rules } from './eslint/rules/code-quality.js'
import { comment_why_only_plugin } from './eslint/rules/comment-why-only.js'
import {
	english_only_prose_plugin,
	JAPANESE_RATIONALE_DIRECTORY,
} from './eslint/rules/english-only-prose.js'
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

// Hand-written distributed JS modules: no TS annotations available, so the TS-only style rules
// that assume a `.ts` source are relaxed exactly as they are for the eslint presets.
const DISTRIBUTED_JS_FILES = ['env/*.js', 'eslint/*.js', 'ports/*.js']
const ESLINT_TEST_FILES = ['eslint/*.test.ts']
const TEMPLATE_FILES = ['templates/**/*.ts']

export default [
	{ ignores: ['templates/**'] },
	...create_base_config({
		gitignore_path: new URL('./.gitignore', import.meta.url),
		tsconfig_root_dir: fileURLToPath(new URL('.', import.meta.url)),
	}),
	{
		files: DISTRIBUTED_JS_FILES,
		rules: {
			'@typescript-eslint/explicit-function-return-type': 'off',
			'@typescript-eslint/explicit-module-boundary-types': 'off',
			'no-restricted-syntax': 'off',
			'max-lines-per-function': 'off',
			'import/extensions': 'off',
		},
	},
	{
		files: ESLINT_TEST_FILES,
		rules: {
			'import/extensions': 'off',
			'@typescript-eslint/no-unsafe-assignment': 'off',
			'@typescript-eslint/no-unsafe-call': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'off',
			'@typescript-eslint/no-unsafe-return': 'off',
		},
	},
	{
		files: TEMPLATE_FILES,
		rules: {
			'no-restricted-syntax': 'off',
			'@typescript-eslint/explicit-function-return-type': 'off',
			'@typescript-eslint/explicit-module-boundary-types': 'off',
		},
	},
	// Issue #6489: kit's own test-helper bans, composed onto `code-quality.js`'s selectors for the same
	// reason as the bans below. They sit before those re-statements so a `*.spec.*` or `tests/` file
	// still reports the rename instruction.
	{
		files: TEST_HELPER_BAN_PATTERNS,
		rules: TEST_HELPER_BAN_ENTRIES.reduce(
			(rules, entry) => extend_restricted_syntax(rules, entry),
			code_quality_rules,
		),
	},
	// Issue #9934: distributed tests cannot import `temporary_directory`, so they keep `mkdtempSync` and
	// drop only that ban here; an in-file disable comment would be an unused directive in a consumer.
	{
		files: MKDTEMP_SYNC_EXEMPT_FILES,
		rules: extend_restricted_syntax(code_quality_rules, CLEAR_ALL_MOCKS_IN_BEFORE_EACH_ENTRY),
	},
	// joshuafolkken/kit#1233: `create_base_config` above wires the test-filename bans in, and the two
	// blocks before this one switch `no-restricted-syntax` off wholesale — for the export-convention
	// selectors a hand-written `.js` module cannot satisfy — which takes the bans with it. Flat config
	// resolves later blocks last, so re-stating them here is what keeps `eslint/foo.spec.js` an error
	// in the repository that distributes the rule. The globs and messages come from the same module
	// the base config imports, so there is one source for both.
	//
	// joshuafolkken/kit#1414: these re-statements are not scoped to the two blocks above — they match
	// every banned file in the repository — so they have to compose `no-restricted-syntax` exactly as
	// the base config does. Set to the ban alone, they would replace the base config's composed entry
	// and take `code-quality.js`'s selectors away from every `*.spec.*` and `tests/` file in kit.
	//
	// The composition has one deliberate side effect: a banned file under `DISTRIBUTED_JS_FILES` —
	// `eslint/foo.spec.js`, say — now reports the export-convention selectors that block relaxes, on
	// top of the ban. Such a file is a lint error either way and its only correct fix is the rename,
	// so the extra report costs nothing; every `.js` module that is not itself banned keeps the
	// relaxation untouched.
	{
		files: SPEC_FILENAME_PATTERNS,
		rules: extend_restricted_syntax(code_quality_rules, SPEC_FILENAME_ENTRY),
	},
	{
		files: CENTRALIZED_TESTS_DIRECTORY_PATTERNS,
		rules: extend_restricted_syntax(code_quality_rules, CENTRALIZED_TESTS_DIRECTORY_ENTRY),
	},
	// Issue #2124: enforce the English-only Content rule for comments and test titles. It is wired here
	// rather than in the distributed base config because it is kit's own convention; the off block that
	// follows is the Content-rules exception for `eslint/rules/`, where a rule module may explain its
	// rationale in Japanese. The off block comes last so nothing re-enables it for those files.
	{
		plugins: {
			kit: { rules: { ...english_only_prose_plugin.rules, ...comment_why_only_plugin.rules } },
		},
		rules: {
			'kit/english-only-prose': 'error',
			'kit/no-history-comment': 'error',
			'kit/no-measurement-comment': 'error',
		},
	},
	{
		files: [`${JAPANESE_RATIONALE_DIRECTORY}**`],
		rules: { 'kit/english-only-prose': 'off' },
	},
]
