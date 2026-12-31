import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
	ESLINT_CACHE_FILE,
	ESLINT_CACHE_FLAGS,
	PRETTIER_CACHE_FLAGS,
} from '#scripts/josh/josh-command-types'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lint_gate_scope } from './lint-gate-scope'
import { linter_choice } from './linter-choice'

const make_directory = temporary_directory()

afterEach(() => vi.restoreAllMocks())

// joshuafolkken/kit#4085: the gate lints the branch's changed files, and falls back to the whole tree
// wherever a cache entry would not see the change — CI, a changed configuration, an unreadable change.

// Real paths in this repository, because the narrowed scope drops a path the tree does not hold.
const ROOT = process.cwd()
const SOURCE = path.join(ROOT, 'scripts', 'lint', 'lint-gate-scope.ts')
const NOT_CI = {}
const IN_CI = { CI: 'true' }
const ESLINT_CONFIG = 'eslint.config.js'
const WIRED_RULE = 'eslint/rules/naming-convention.js'

function scope_of(relative: string): ReturnType<typeof lint_gate_scope.resolve_gate_scope> {
	return lint_gate_scope.resolve_gate_scope([SOURCE, path.join(ROOT, relative)], ROOT, NOT_CI)
}

describe('lint_gate_scope.resolve_gate_scope for unimported modules', () => {
	it('uses the supplied checkout config rather than the running checkout config', () => {
		const root = make_directory('kit-lint-scope-')
		const rule = path.join(root, WIRED_RULE)

		mkdirSync(path.dirname(rule), { recursive: true })
		writeFileSync(rule, '')
		writeFileSync(path.join(root, ESLINT_CONFIG), '')

		expect(lint_gate_scope.resolve_gate_scope([rule], root, NOT_CI).mode).toBe('related')
	})

	it.each(['eslint/config-fingerprint.test.ts'])(
		'keeps %j scoped when the config does not import it',
		(relative) => {
			expect(scope_of(relative).mode).toBe('related')
		},
	)
})

describe('lint_gate_scope.resolve_gate_scope', () => {
	it('narrows to the changed files outside CI', () => {
		const scope = lint_gate_scope.resolve_gate_scope([SOURCE], ROOT, NOT_CI)

		expect(scope).toStrictEqual({ mode: 'related', files: [SOURCE], reason: '1 changed file(s)' })
	})

	it('lints the whole tree in CI, whatever changed', () => {
		const scope = lint_gate_scope.resolve_gate_scope([SOURCE], ROOT, IN_CI)

		expect(scope).toStrictEqual({ mode: 'all', files: [], reason: lint_gate_scope.CI_REASON })
	})

	it.each([
		'package.json',
		'pnpm-lock.yaml',
		'.npmrc',
		'.prettierignore',
		'.prettierrc.json',
		'prettier.config.js',
		'prettier/index.js',
		ESLINT_CONFIG,
		WIRED_RULE,
		'eslint/rules/comment-why-only.js',
		'tsconfig.json',
		'tsconfig/base.json',
		'svelte.config.js',
	])('lints the whole tree when %j changed', (relative) => {
		expect(scope_of(relative)).toStrictEqual({
			mode: 'all',
			files: [],
			reason: lint_gate_scope.CONFIG_REASON,
		})
	})

	it('lints the whole tree when the change could not be read', () => {
		const scope = lint_gate_scope.resolve_gate_scope(undefined, ROOT, NOT_CI)

		expect(scope.mode).toBe('all')
	})
})

describe('lint_gate_scope.narrowed_run', () => {
	it('lints the given files on the gate’s own caches', () => {
		vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(false)
		const narrowed = lint_gate_scope.narrowed_run([SOURCE])

		expect(narrowed.linter).toStrictEqual(expect.arrayContaining([SOURCE, ...ESLINT_CACHE_FLAGS]))
		expect(narrowed.prettier).toStrictEqual(
			expect.arrayContaining([SOURCE, ...PRETTIER_CACHE_FLAGS]),
		)
		expect(narrowed.eslint_cache_file).toBe(ESLINT_CACHE_FILE)
	})

	// joshuafolkken/kit#6684: a lane's gate skips the whole-tree lint, so each file it changed must
	// still reach the linter for its violations to fail the gate.
	it.each([
		['eslint', false],
		['oxlint', true],
	])('hands %s every changed file a lane gate narrows to', (tool, is_oxlint) => {
		vi.spyOn(linter_choice, 'uses_oxlint').mockReturnValue(is_oxlint)
		const changed = [SOURCE, path.join(ROOT, 'scripts', 'lint', 'lint-related-scope.ts')]
		const scope = lint_gate_scope.resolve_gate_scope(changed, ROOT, NOT_CI)

		expect(lint_gate_scope.narrowed_run(scope.files).linter).toStrictEqual(
			expect.arrayContaining([tool, ...changed]),
		)
	})
})
