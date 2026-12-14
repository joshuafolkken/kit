import { describe, expect, it } from 'vitest'
import { release_history, type HistoryReader } from './release-history'

const CURRENT = '1.339.0'
const PREVIOUS = '1.338.0'
const THREE = 3
const BASE_SHA = 'base'
const OLDEST_MS = 1_700_000_000_000

function manifest(version: string): string {
	return JSON.stringify({ name: '@joshuafolkken/kit', version })
}

// `git show <ref>:package.json` answers per revision, so the fake is keyed the same way and throws
// for a revision it does not know — exactly as git does for a path absent at that revision.
function reader_for(input: {
	shas: Array<string>
	manifests: Map<string, string>
	merges?: number
	oldest_merge_ms?: () => Promise<number | undefined>
	is_shallow?: boolean
}): HistoryReader {
	return {
		log_first_parent: async () => input.shas,
		show_file: async (spec) => {
			const found = input.manifests.get(spec)

			if (found === undefined) throw new Error(`no such path: ${spec}`)

			return found
		},
		count_merges: async () => input.merges ?? 0,
		oldest_merge_ms: input.oldest_merge_ms ?? (async () => OLDEST_MS),
		is_shallow: async () => input.is_shallow ?? false,
	}
}

// `./` matches what `read_version_at` asks git for — cwd-relative, so it agrees with the
// `git log -- package.json` that produced the revisions.
function manifests_of(entries: Array<[string, string]>): Map<string, string> {
	return new Map(
		entries.map(([reference, version]) => [`${reference}:./package.json`, manifest(version)]),
	)
}

function plan_reader(merges: number): HistoryReader {
	return reader_for({
		shas: [BASE_SHA],
		manifests: manifests_of([
			[BASE_SHA, CURRENT],
			[`${BASE_SHA}^`, PREVIOUS],
		]),
		merges,
	})
}

describe('release_history.parse_version', () => {
	it('reads the version out of a package.json blob', () => {
		expect(release_history.parse_version(manifest(CURRENT))).toBe(CURRENT)
	})

	it('answers undefined for a blob it cannot read as a package.json', () => {
		expect(release_history.parse_version('not json')).toBeUndefined()
		expect(release_history.parse_version('{}')).toBeUndefined()
		expect(release_history.parse_version(undefined)).toBeUndefined()
	})
})

describe('release_history.read_base', () => {
	it('finds the newest commit that moved the version', async () => {
		const reader = reader_for({
			shas: ['c3', 'c2'],
			manifests: manifests_of([
				['c3', CURRENT],
				['c2', PREVIOUS],
				['c2^', '1.337.0'],
			]),
		})

		expect(await release_history.read_base(reader)).toBe('c3')
	})

	it('walks past commits that touched package.json without moving the version', async () => {
		const reader = reader_for({
			shas: ['deps', 'release'],
			manifests: manifests_of([
				['deps', CURRENT],
				['release', CURRENT],
				['release^', PREVIOUS],
			]),
		})

		expect(await release_history.read_base(reader)).toBe('release')
	})

	it('answers undefined when no commit in range moved the version', async () => {
		const reader = reader_for({ shas: [], manifests: new Map() })

		expect(await release_history.read_base(reader)).toBeUndefined()
	})
})

describe('release_history.read_base — a fresh repository', () => {
	// A root commit has no parent, so `root^:package.json` fails like an absent path.
	it('answers the root commit that introduced the version', async () => {
		const reader = reader_for({
			shas: ['deps', 'init', 'root'],
			manifests: manifests_of([
				['deps', CURRENT],
				['init', CURRENT],
				['root', CURRENT],
			]),
		})

		expect(await release_history.read_base(reader)).toBe('root')
	})

	it('still refuses when the search limit is hit without a version change', async () => {
		const shas = Array.from(
			{ length: release_history.BASE_SEARCH_LIMIT },
			(_, index) => `c${String(index)}`,
		)
		const reader = reader_for({
			shas,
			manifests: manifests_of(shas.map((sha) => [sha, CURRENT])),
		})

		expect(await release_history.read_base(reader)).toBeUndefined()
	})
})

// In a shallow clone the log ends at the boundary, which is not where the version began.
describe('release_history.read_base — a shallow clone', () => {
	it('refuses a shallow clone whose log ran out before a version change', async () => {
		const reader = reader_for({
			shas: ['deps', 'boundary'],
			manifests: manifests_of([
				['deps', CURRENT],
				['boundary', CURRENT],
			]),
			is_shallow: true,
		})

		await expect(release_history.read_base(reader)).rejects.toThrow(/git fetch --unshallow/u)
	})

	it('keeps a version change found inside a shallow clone', async () => {
		const reader = reader_for({
			shas: ['c2', 'c1'],
			manifests: manifests_of([
				['c2', CURRENT],
				['c1', PREVIOUS],
			]),
			is_shallow: true,
		})

		expect(await release_history.read_base(reader)).toBe('c2')
	})
})

const ORIGIN_DEFAULT = 'origin/main'

describe('release_history.read_current_version', () => {
	// `josh release` reads the version from `origin/<default>` rather than the checkout's own
	// package.json, so the number it raises is main's latest (joshuafolkken/kit#2411).
	it('reads the version at the tip it is given', async () => {
		const reader = reader_for({
			shas: [],
			manifests: manifests_of([[ORIGIN_DEFAULT, CURRENT]]),
		})

		expect(await release_history.read_current_version(ORIGIN_DEFAULT, reader)).toBe(CURRENT)
	})

	it('answers undefined when the tip has no readable package.json', async () => {
		const reader = reader_for({ shas: [], manifests: new Map() })

		expect(await release_history.read_current_version(ORIGIN_DEFAULT, reader)).toBeUndefined()
	})
})

describe('release_history.read_release_plan', () => {
	it('raises the version by one minor per merge since the base', async () => {
		const plan = await release_history.read_release_plan(CURRENT, plan_reader(THREE))

		expect(plan?.base).toBe(BASE_SHA)
		expect(plan?.pending).toBe(THREE)
		expect(plan?.next_version).toBe('1.342.0')
	})

	it('reports zero pending merges rather than proposing a version', async () => {
		const plan = await release_history.read_release_plan(CURRENT, plan_reader(0))

		expect(plan?.pending).toBe(0)
		expect(plan?.next_version).toBe(CURRENT)
	})

	it('answers undefined when the base could not be found', async () => {
		const plan = await release_history.read_release_plan(
			CURRENT,
			reader_for({ shas: [], manifests: new Map() }),
		)

		expect(plan).toBeUndefined()
	})
})

describe('release_history.read_release_plan — the oldest unreleased merge', () => {
	it('carries when the oldest unreleased merge landed', async () => {
		const plan = await release_history.read_release_plan(CURRENT, plan_reader(THREE))

		expect(plan?.oldest_merge_ms).toBe(OLDEST_MS)
	})

	it('has no oldest merge with nothing pending', async () => {
		const plan = await release_history.read_release_plan(CURRENT, plan_reader(0))

		expect(plan?.oldest_merge_ms).toBeUndefined()
	})

	it('keeps the count when the oldest merge cannot be read', async () => {
		const reader = reader_for({
			shas: [BASE_SHA],
			manifests: manifests_of([
				[BASE_SHA, CURRENT],
				[`${BASE_SHA}^`, PREVIOUS],
			]),
			merges: THREE,
			oldest_merge_ms: async () => {
				throw new Error('git log failed')
			},
		})
		const plan = await release_history.read_release_plan(CURRENT, reader)

		expect(plan?.pending).toBe(THREE)
		expect(plan?.oldest_merge_ms).toBeUndefined()
	})
})
