import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { TSC_ARGS } from '#scripts/gate/tsc-arguments'
import { plan_commands } from '#scripts/hooks/format-edited-file'
import { package_path } from '#scripts/init/init-paths'
import { yaml_config_fixture } from '#scripts/lib/yaml-config-fixture'
import { CSPELL_ARGS } from '#scripts/lint/cspell-cached'
import { ESLINT_FIX_ARGS, PRETTIER_WRITE_ARGS } from '#scripts/lint/format'
import { ESLINT_ARGS, PRETTIER_ARGS } from '#scripts/lint/lint-parallel'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { COMMAND_MAP } from './josh-command-map'
import {
	CSPELL_CACHE_FLAGS,
	ESLINT_CACHE_FLAGS,
	ESLINT_EDIT_CACHE_FLAGS,
	ESLINT_RELATED_CACHE_FLAGS,
	ESLINT_RELATED_FIX_CACHE_FLAGS,
	GATE_CACHE_SPECS,
	IGNORED_CACHE_FILES,
	PRETTIER_CACHE_FILE,
	PRETTIER_CACHE_FLAGS,
	PRETTIER_RELATED_CACHE_FILE,
	SHARED_CACHE_SPECS,
	TS_CACHE_FLAGS,
} from './josh-command-types'

// Incremental type and spell checks require both a command flag and an ignore rule for its cache.
// Omitting the flag wastes checks; omitting the ignore can commit or spell-check generated cache
// content (joshuafolkken/kit#1256).
const GITIGNORE_PATHS: ReadonlyArray<string> = ['.gitignore', 'templates/gitignore']
// The distributed dictionary. A consumer's `.gitignore` only gains the patterns on its next
// `josh sync`, while the flags that write the files arrive with the package itself, so the
// exclusion cannot rest on `useGitignore` alone.
const DISTRIBUTED_CSPELL_CONFIG = 'cspell/index.yaml'
// A project with only an ESLint configuration: the edit hook lints kit's own root with Oxlint.
const ESLINT_PROJECT = temporary_directory('suite')('gate-cache-flags-')
const EDITED_PATH = path.join(ESLINT_PROJECT, 'app.ts')

writeFileSync(path.join(ESLINT_PROJECT, 'eslint.config.js'), 'export default []\n')
writeFileSync(EDITED_PATH, '\n')

interface CspellConfig {
	ignorePaths?: Array<string>
}

function read_ignore_lines(relative_path: string): Array<string> {
	return readFileSync(package_path(relative_path), 'utf8')
		.split('\n')
		.map((line) => line.trim())
}

function read_cspell_ignore_paths(): Array<string> {
	const config = yaml_config_fixture.load_yaml_config(DISTRIBUTED_CSPELL_CONFIG) as CspellConfig

	return config.ignorePaths ?? []
}

describe('verification gate cache flags', () => {
	it('type-checks incrementally into a named build-info file', () => {
		expect(COMMAND_MAP['check']?.script).toBe('scripts/gate/type-check-command.ts')
		// Joined rather than compared element-wise: `--tsBuildInfoFile` and `.tsbuildinfo` are a flag
		// and its value, and a membership check passes on an order that would make `tsc` read
		// `--incremental` as the file name.
		expect(TSC_ARGS.join(' ')).toContain(`--noEmit ${TS_CACHE_FLAGS.join(' ')}`)
	})

	it('spell-checks from a content-addressed cache at a named location', () => {
		expect(CSPELL_ARGS.join(' ')).toContain(CSPELL_CACHE_FLAGS.join(' '))
	})

	// `josh lint` runs `lint-parallel.ts`, never the `lint:eslint` map entry, so asserting only the
	// entry above would stay green while the gate's own lint step wrote a cache nothing ignores.
	it('runs the gate lint step through the same eslint cache', () => {
		expect(ESLINT_ARGS.join(' ')).toContain(ESLINT_CACHE_FLAGS.join(' '))
	})

	it('formats through the same eslint cache the lint check uses', () => {
		expect(ESLINT_FIX_ARGS.join(' ')).toContain(ESLINT_CACHE_FLAGS.join(' '))
	})

	// joshuafolkken/kit#3948: a whole-tree `prettier --check .` was measured at 36 s cold.
	it('checks and formats through one prettier content cache', () => {
		expect(PRETTIER_ARGS.join(' ')).toContain(PRETTIER_CACHE_FLAGS.join(' '))
		expect(PRETTIER_WRITE_ARGS.join(' ')).toContain(PRETTIER_CACHE_FLAGS.join(' '))
	})

	it("shares the scoped fix pass's cache across lanes as the scoped lint's is shared", () => {
		const shared = SHARED_CACHE_SPECS.map((spec) => spec.cache_file)

		expect(shared).toContain(ESLINT_RELATED_FIX_CACHE_FLAGS.at(-1))
	})

	// Prettier hashes each file's absolute path into its entry, so a rebased copy from another
	// checkout misses on every file: seeding or sharing one would only cost the copy.
	it('neither seeds nor shares a prettier cache across checkouts', () => {
		const portable = [...GATE_CACHE_SPECS, ...SHARED_CACHE_SPECS].map((spec) => spec.cache_file)

		expect(portable).not.toContain(PRETTIER_CACHE_FILE)
		expect(portable).not.toContain(PRETTIER_RELATED_CACHE_FILE)
	})
})

// joshuafolkken/kit#1332: the `PostToolUse` edit hook runs eslint too, and ESLint started *without*
// `--cache` deletes whatever sits at `--cache-location` — so every single edit destroyed the cache
// the gate had just filled, and both gates of a run then paid a cold lint (59.4s and 54.5s, against
// 3.0s warm). Two things have to hold, and neither implies the other: the hook has to pass the flags
// at all, and it has to pass a location that is not the gate's — the two run concurrently, and each
// eslint run rewrites its cache file whole from the copy it loaded at start-up, so a shared file
// would have the two writers silently discarding each other's entries.
describe('the edit hook keeps off the cache the gate reads', () => {
	// Read off the command the hook actually builds rather than off the constant it builds it from,
	// and joined rather than compared by membership: a flag and its value are a pair, and a membership
	// check passes on an order that would make eslint read `--cache-strategy` as the location. The
	// edited path is required to follow them, so the flags cannot drift apart from the file they
	// govern.
	it('lints an edited file through a cache of its own', () => {
		const [eslint_command] = plan_commands(EDITED_PATH, ESLINT_PROJECT)

		expect(eslint_command?.command_arguments.join(' ')).toContain(
			`${ESLINT_EDIT_CACHE_FLAGS.join(' ')} ${EDITED_PATH}`,
		)
	})

	it('never names the cache file the gate writes', () => {
		expect(ESLINT_EDIT_CACHE_FLAGS.at(-1)).not.toBe(ESLINT_CACHE_FLAGS.at(-1))
	})
})

// joshuafolkken/kit#1347, the first of the two defects it records: ESLint decides a cache entry is
// still valid from the file's content hash plus a hash of the *serialized* config, and serializing
// drops every rule's `create` — so editing `eslint/rules/*.js` left every entry in every cache file
// valid, and `pnpm josh lint` reported the pre-edit verdict for each file the change did not touch.
// The fix is one value in the shared config (`eslint/config-fingerprint.js`), which is why what has to
// be asserted here is that **neither side steps around that config**. A run given `--config` or
// `--no-config-lookup` would lint against something else and keep its stale entries, with every test
// in `eslint/config-fingerprint.test.ts` still green.
describe('a rule-module edit invalidates both sides', () => {
	const CONFIG_BYPASS_FLAGS: ReadonlyArray<string> = ['--config', '-c', '--no-config-lookup']

	it('lints the gate through the project config the fingerprint lives in', () => {
		for (const flag of CONFIG_BYPASS_FLAGS) {
			expect(ESLINT_ARGS, `the gate lint bypasses the project config with ${flag}`).not.toContain(
				flag,
			)
		}
	})

	it('lints an edited file through that same project config', () => {
		const [eslint_command] = plan_commands(EDITED_PATH, ESLINT_PROJECT)

		expect(eslint_command?.bin).toBe('eslint')

		for (const flag of CONFIG_BYPASS_FLAGS) {
			expect(
				eslint_command?.command_arguments ?? [],
				`the edit hook bypasses the project config with ${flag}`,
			).not.toContain(flag)
		}
	})
})

// joshuafolkken/kit#1347, the second defect: `josh gate` lints beside the review (the whole tree then, the branch's changed files since #4085) while
// an implementation loop calls `josh lint:related` between edits, so those two overlap exactly as the
// hook and the gate do. Each eslint run rewrites its cache file whole from the copy it loaded at
// start-up, so on one file the run that finished last discarded the other's entries.
// That the scoped lint actually runs against its own location is asserted where the arguments are
// built, in `scripts/lint/lint-related-scope.test.ts`; what belongs here is the property no single command
// can state — that the locations are separate files.
//
// **These are the runs a workflow can have in flight at once**, not every eslint run in the
// package. `josh health`, `josh format` and `josh lint:fix` still write the gate's `.eslintcache`, and
// deliberately so: each lints the whole tree, so its entries are the gate's own, and none of them is
// started by a run while the gate is going. Reading this as "no two eslint runs ever share a file"
// would over-claim.
describe('the runs a workflow can have in flight never share a cache file', () => {
	it('gives each of them a location of its own', () => {
		const locations = [
			ESLINT_CACHE_FLAGS,
			ESLINT_EDIT_CACHE_FLAGS,
			ESLINT_RELATED_CACHE_FLAGS,
			ESLINT_RELATED_FIX_CACHE_FLAGS,
		].map((flags) => flags.at(-1))

		expect(new Set(locations).size).toBe(locations.length)
	})
})

describe('cache files stay out of the repository', () => {
	for (const relative_path of GITIGNORE_PATHS) {
		it(`${relative_path} ignores every cache this package writes`, () => {
			const lines = read_ignore_lines(relative_path)

			for (const cache_file of IGNORED_CACHE_FILES) {
				expect(lines, `${relative_path} does not ignore ${cache_file}`).toContain(cache_file)
			}
		})
	}

	it(`${DISTRIBUTED_CSPELL_CONFIG} excludes them without waiting for a josh sync`, () => {
		const ignore_paths = read_cspell_ignore_paths()

		for (const cache_file of IGNORED_CACHE_FILES) {
			expect(ignore_paths, `${cache_file} is not excluded`).toContain(`**/${cache_file}`)
		}
	})
})
