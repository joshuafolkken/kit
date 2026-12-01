import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { hook_launch } from '#scripts/init/hook-launch'
import {
	CSPELL_CACHE_FILE,
	ESLINT_CACHE_FILE,
	GATE_CACHE_FILES,
	TS_BUILD_INFO_FILE,
} from '#scripts/josh/josh-command-types'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it } from 'vitest'
import { lane_cache } from './lane-cache'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#1849: a fresh lane copies the gate's content-addressed caches from the main
// checkout so its first `josh gate` is warm. A tool runs against its per-lane file, then atomically
// publishes the whole cache to main; overlapping publications intentionally use last-writer-wins.

const scratch = make_directory('lane-cache-test-')
const SOURCE = path.join(scratch, 'main')
const DESTINATION = path.join(scratch, 'lane')
const SECOND_DESTINATION = path.join(scratch, 'second-lane')

// A definite cache name at `index`: the suite needs one or two specific files, and indexing the
// readonly list directly is `string | undefined` under the strict index check.
function cache_at(index: number): string {
	const cache_file = GATE_CACHE_FILES[index]

	if (cache_file === undefined) throw new Error(`no gate cache file at index ${String(index)}`)

	return cache_file
}

function cache_content(cache_file: string, root: string, content: string): string {
	return JSON.stringify(cache_file === ESLINT_CACHE_FILE ? [path.join(root, content)] : content)
}

function source_cache(cache_file: string, content: string): void {
	writeFileSync(path.join(SOURCE, cache_file), cache_content(cache_file, SOURCE, content))
}

function is_in_destination(cache_file: string): boolean {
	return existsSync(path.join(DESTINATION, cache_file))
}

beforeEach(() => {
	rmSync(SOURCE, { force: true, recursive: true })
	rmSync(DESTINATION, { force: true, recursive: true })
	rmSync(SECOND_DESTINATION, { force: true, recursive: true })
	mkdirSync(SOURCE, { recursive: true })
	mkdirSync(DESTINATION, { recursive: true })
	mkdirSync(SECOND_DESTINATION, { recursive: true })
})

describe("seeding a lane's verification caches", () => {
	it('copies every gate cache the main checkout has', () => {
		for (const cache_file of GATE_CACHE_FILES) source_cache(cache_file, `warm:${cache_file}`)

		lane_cache.seed_caches(SOURCE, DESTINATION)

		for (const cache_file of GATE_CACHE_FILES) {
			expect(readFileSync(path.join(DESTINATION, cache_file), 'utf8')).toBe(
				cache_content(cache_file, DESTINATION, `warm:${cache_file}`),
			)
		}
	})

	it('rebases absolute paths inside an eslint cache', () => {
		const relative_file = path.join('scripts', 'lint', 'lint-parallel.ts')

		source_cache(ESLINT_CACHE_FILE, relative_file)

		lane_cache.seed_caches(SOURCE, DESTINATION)

		const copied = readFileSync(path.join(DESTINATION, ESLINT_CACHE_FILE), 'utf8')

		expect(copied).toContain(path.join(DESTINATION, relative_file))
		expect(copied).not.toContain(path.join(SOURCE, relative_file))
	})
})

describe('a seeded eslint cache never outlives a rule or config change', () => {
	// ESLint decides reuse by comparing each entry's stored hashes with the current config's, so a
	// copy that kept every non-path value exactly still misses once a rule or the config changes.
	it('rebases only paths and keeps the config and result hashes byte for byte', () => {
		function entry(root: string): unknown {
			return {
				key: path.join(root, 'a.ts'),
				value: { hashOfConfig: 'config-hash', meta: { hash: 'result-hash' } },
			}
		}

		writeFileSync(path.join(SOURCE, ESLINT_CACHE_FILE), JSON.stringify([entry(SOURCE)]))
		lane_cache.seed_caches(SOURCE, DESTINATION)

		const copied: unknown = JSON.parse(
			readFileSync(path.join(DESTINATION, ESLINT_CACHE_FILE), 'utf8'),
		)

		expect(copied).toStrictEqual([entry(DESTINATION)])
	})

	it('leaves a stale destination untouched when the source cache is malformed', () => {
		writeFileSync(path.join(SOURCE, ESLINT_CACHE_FILE), '{not json')
		writeFileSync(path.join(DESTINATION, ESLINT_CACHE_FILE), '[]')

		expect(() => {
			lane_cache.seed_caches(SOURCE, DESTINATION)
		}).not.toThrow()
		expect(readFileSync(path.join(DESTINATION, ESLINT_CACHE_FILE), 'utf8')).toBe('[]')
	})
})

describe('continuous lane cache sharing', () => {
	it('continuously shares each declared portable cache', () => {
		for (const cache_file of GATE_CACHE_FILES) source_cache(cache_file, `shared:${cache_file}`)

		lane_cache.sync_cache(SOURCE, DESTINATION, ESLINT_CACHE_FILE)
		lane_cache.sync_cache(SOURCE, DESTINATION, CSPELL_CACHE_FILE)

		expect(is_in_destination(ESLINT_CACHE_FILE)).toBe(true)
		expect(is_in_destination(CSPELL_CACHE_FILE)).toBe(true)
		expect(is_in_destination(TS_BUILD_INFO_FILE)).toBe(false)
		expect(readFileSync(path.join(DESTINATION, CSPELL_CACHE_FILE), 'utf8')).toBe(
			readFileSync(path.join(SOURCE, CSPELL_CACHE_FILE), 'utf8'),
		)
	})

	it('keeps an existing cache when the incoming eslint cache is invalid', () => {
		const destination_cache = path.join(DESTINATION, ESLINT_CACHE_FILE)

		writeFileSync(path.join(SOURCE, ESLINT_CACHE_FILE), 'not json')
		writeFileSync(destination_cache, 'existing')

		lane_cache.sync_cache(SOURCE, DESTINATION, ESLINT_CACHE_FILE)

		expect(readFileSync(destination_cache, 'utf8')).toBe('existing')
	})
})

describe('concurrent lane cache publication', () => {
	it('atomically keeps the last completed lane cache', () => {
		const relative_file = path.join('scripts', 'shared.ts')

		writeFileSync(
			path.join(DESTINATION, ESLINT_CACHE_FILE),
			JSON.stringify([path.join(DESTINATION, relative_file), 'first']),
		)
		writeFileSync(
			path.join(SECOND_DESTINATION, ESLINT_CACHE_FILE),
			JSON.stringify([path.join(SECOND_DESTINATION, relative_file), 'second']),
		)

		lane_cache.sync_cache(DESTINATION, SOURCE, ESLINT_CACHE_FILE)
		lane_cache.sync_cache(SECOND_DESTINATION, SOURCE, ESLINT_CACHE_FILE)

		const published = readFileSync(path.join(SOURCE, ESLINT_CACHE_FILE), 'utf8')

		expect(published).toContain(path.join(SOURCE, relative_file))
		expect(published).toContain('second')
		expect(published).not.toContain('first')
	})
})

describe('best-effort lane cache seeding', () => {
	// A checkout that has never run the gate has some caches and not others; the present ones still
	// seed and the absent ones are skipped rather than failing the copy.
	it('skips a cache the main checkout does not have, copying the rest', () => {
		const present = cache_at(0)
		const absent = cache_at(1)

		source_cache(present, 'warm')

		lane_cache.seed_caches(SOURCE, DESTINATION)

		expect(is_in_destination(present)).toBe(true)
		expect(is_in_destination(absent)).toBe(false)
	})

	it('copies nothing when the main checkout has no caches at all', () => {
		lane_cache.seed_caches(SOURCE, DESTINATION)

		for (const cache_file of GATE_CACHE_FILES) expect(is_in_destination(cache_file)).toBe(false)
	})

	// The copy is an independent file, so a lane rewriting its own cache cannot reach back into the
	// main checkout's or another lane's — which is what makes warming safe under the fan-out.
	it('copies into a file independent of the source', () => {
		const cache_file = cache_at(0)

		source_cache(cache_file, 'original')

		lane_cache.seed_caches(SOURCE, DESTINATION)
		writeFileSync(path.join(DESTINATION, cache_file), 'rewritten by the lane')

		expect(readFileSync(path.join(SOURCE, cache_file), 'utf8')).toBe(
			cache_content(cache_file, SOURCE, 'original'),
		)
	})

	// Warming must never fail the open: a destination that is not there is skipped, not thrown.
	it('does not throw when the destination directory is missing', () => {
		source_cache(cache_at(0), 'warm')

		expect(() => {
			lane_cache.seed_caches(SOURCE, path.join(scratch, 'no-such-lane'))
		}).not.toThrow()
	})
})

// joshuafolkken/kit#2160: a fresh lane also copies the git-ignored `dist/hooks/` bundles from the
// main checkout, so its child launches each hook off `node dist/hooks/<name>.js` instead of the slow
// `pnpm josh …` fallback. Best-effort, exactly like the gate-cache warming above.
const HOOK_BUNDLE_NAME = 'pretool-guard.js'

function source_hook_bundle(content: string): void {
	const bundle_directory = path.join(SOURCE, hook_launch.HOOK_DIST_DIR)

	mkdirSync(bundle_directory, { recursive: true })
	writeFileSync(path.join(bundle_directory, HOOK_BUNDLE_NAME), content)
}

function destination_hook_bundle(): string {
	return path.join(DESTINATION, hook_launch.HOOK_DIST_DIR, HOOK_BUNDLE_NAME)
}

describe("seeding a lane's hook bundles", () => {
	it('copies the pre-built hook bundles the main checkout has', () => {
		const body = 'bundle body'

		source_hook_bundle(body)

		lane_cache.seed_hook_bundles(SOURCE, DESTINATION)

		expect(readFileSync(destination_hook_bundle(), 'utf8')).toBe(body)
	})

	// A clone that never ran `pnpm build` has no bundles: the lane opens on the fallback path rather
	// than failing, so nothing is copied and nothing throws.
	it('copies nothing when the main checkout has no bundles', () => {
		expect(() => {
			lane_cache.seed_hook_bundles(SOURCE, DESTINATION)
		}).not.toThrow()

		expect(existsSync(path.join(DESTINATION, hook_launch.HOOK_DIST_DIR))).toBe(false)
	})

	// The copy is independent, so a lane rewriting a bundle cannot reach back into the main checkout's.
	it('copies into files independent of the source', () => {
		const original = 'source bundle'

		source_hook_bundle(original)

		lane_cache.seed_hook_bundles(SOURCE, DESTINATION)
		writeFileSync(destination_hook_bundle(), 'lane rewrite')

		expect(
			readFileSync(path.join(SOURCE, hook_launch.HOOK_DIST_DIR, HOOK_BUNDLE_NAME), 'utf8'),
		).toBe(original)
	})
})
