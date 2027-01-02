import { describe, expect, it } from 'vitest'
import { ci_yml_fixture } from './ci-yml-fixture'

// joshuafolkken/kit#1347: the eslint cache key hashed `eslint/**/*.ts`, and in `eslint/` the only
// `.ts` files are the tests. So the key was the exact inverse of what makes a cache entry stale — a
// rule edit left it unchanged, a test edit busted it — and nothing asserted either half.
//
// It matters more now than it did. The fingerprint in `eslint/config-fingerprint.js` invalidates the
// entries themselves, so a rule edit under the old key would restore a cache whose every entry is
// stale, lint cold, and then save nothing back because the key it hit was already there: a cold lint
// on that run and on every run after it.
//
// **Asserted on the parsed input rather than on the file's text.** The key now carries a comment
// quoting the glob directly above it, so a whole-file `toContain` would pass on a workflow whose real
// key had regressed while the comment still read correctly — the guard would assert the comment.
//
// Only the distributed template keeps an ESLint cache: this repository's own workflow lints with
// Oxlint, which writes none.
const TEMPLATE_LINT_JOB = 'checks'
const CACHE_STEP_ID = 'eslint-cache'
const KEY_INPUT = 'key'
const RESTORE_KEYS_INPUT = 'restore-keys'
const CONFIG_SOURCE_GLOB = "hashFiles('eslint.config.js', 'eslint/**/*.js')"
const TEST_SOURCE_GLOB = "'eslint/**/*.ts'"
// joshuafolkken/kit#4346: ESLint hashes `process.version` into every entry, and runner images carry
// different Node.js patch releases, so a key without the resolved version restored a cold cache.
const SETUP_NODE_STEP_ID = 'setup-node'
const NODE_VERSION_OUTPUT = 'node-version'
const NODE_VERSION_EXPRESSION = `\${{ steps.${SETUP_NODE_STEP_ID}.outputs.${NODE_VERSION_OUTPUT} }}`
const SETUP_NODE_ACTION = '.github/actions/setup-node/action.yml'

function lint_step(step_id: string): ReturnType<typeof ci_yml_fixture.find_step_by_id> {
	const job = ci_yml_fixture.find_job(ci_yml_fixture.TEMPLATE_CI_YML, TEMPLATE_LINT_JOB)

	return ci_yml_fixture.find_step_by_id(job, step_id)
}

function eslint_cache_input(input: string): string {
	return String(lint_step(CACHE_STEP_ID)?.with?.[input] ?? '')
}

function eslint_cache_keys(): Array<string> {
	const restore_keys = eslint_cache_input(RESTORE_KEYS_INPUT)
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '')

	return [eslint_cache_input(KEY_INPUT), ...restore_keys]
}

describe('setup-node composite action', () => {
	it('exposes the Node.js version actions/setup-node resolved', () => {
		const action = ci_yml_fixture.load_action(SETUP_NODE_ACTION)
		const step = action.runs.steps.find((candidate) => candidate.id === SETUP_NODE_STEP_ID)

		expect(step?.uses).toContain('actions/setup-node@')
		expect(action.outputs?.[NODE_VERSION_OUTPUT]?.value).toBe(NODE_VERSION_EXPRESSION)
	})
})

describe('eslint cache key in the distributed template', () => {
	// The lookup above returns the empty string for a job or step that is not there, which would let
	// both assertions below pass on a workflow that had lost the cache entirely.
	it('finds the cache step on the job that runs eslint', () => {
		expect(eslint_cache_input(KEY_INPUT)).not.toBe('')
	})

	it('keys the cache on the config sources the fingerprint reads', () => {
		expect(eslint_cache_input(KEY_INPUT)).toContain(CONFIG_SOURCE_GLOB)
	})

	it('keeps the config lineage in every restore-key while allowing another lockfile', () => {
		const keys = eslint_cache_keys()

		for (const key of keys) expect(key).toContain(CONFIG_SOURCE_GLOB)
		expect(keys.at(-1)).toBe(
			`\${{ runner.os }}-${CACHE_STEP_ID}-${NODE_VERSION_EXPRESSION}-\${{ ${CONFIG_SOURCE_GLOB} }}-`,
		)
	})

	it('does not key it on the tests beside them, which no cache entry depends on', () => {
		expect(eslint_cache_input(KEY_INPUT)).not.toContain(TEST_SOURCE_GLOB)
	})

	it('names the Node.js version the job set up in the key and every restore-key', () => {
		const keys = eslint_cache_keys()

		expect(lint_step(SETUP_NODE_STEP_ID)?.uses).toBe('./.github/actions/setup-node')
		expect(keys.length).toBeGreaterThan(1)
		for (const key of keys) expect(key).toContain(`-${CACHE_STEP_ID}-${NODE_VERSION_EXPRESSION}-`)
	})
})
