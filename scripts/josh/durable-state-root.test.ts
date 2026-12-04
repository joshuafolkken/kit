import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PLATFORM_TEMP_ROOT } from '#scripts/josh/platform-temporary'
import { describe, expect, it } from 'vitest'
import { durable_state_root } from './durable-state-root'

const COMMON = '/repository/.git'

function common_git_directory(): string {
	return COMMON
}

function outside_repository(): undefined {
	return undefined
}

// joshuafolkken/kit#9388: a `count` or `owner` bound is its writer's or owner's to keep, so each names
// the test that pins that writer — an `age`, `size` or `single` one is pinned by its own module's suite.
const PINNED_BY: Readonly<Record<string, readonly [file: string, test: string]>> = {
	EVENTS: [
		'scripts/run/event/run-event-stream-bound.test.ts',
		'drops the older stage start once nothing else is disposable, and keeps the newest',
	],
	GH_USAGE: ['scripts/gh/gh-usage-log.test.ts', 'keeps only the newest lines past its cap'],
	UNIT_RUNS: [
		'scripts/test/unit-run-record.test.ts',
		'keeps the file to the last runs the median reads however many are written',
	],
	CARRY: [
		'scripts/run/carry/run-carry-end.test.ts',
		'removes the record, hands back what it held and keeps it as the stopped run',
	],
	BACKLOGRUN_LAUNCH: [
		'scripts/backlog/backlogrun-launch.test.ts',
		'signals the launched parent while it is still that process, and forgets the launch',
	],
}

function writer_bound_kinds(): Set<string> {
	return new Set(
		Object.entries(durable_state_root.BOUND)
			.filter(([, bound]) => bound === 'count' || bound === 'owner')
			.map(([kind]) => kind),
	)
}

// joshuafolkken/kit#9375: a record kind added with no declared bound grows unowned.
describe('durable_state_root.BOUND', () => {
	it('declares a bound for every record prefix and for nothing else', () => {
		const declared = new Set(Object.keys(durable_state_root.BOUND))

		expect(declared).toStrictEqual(new Set(Object.keys(durable_state_root.PREFIX)))
	})

	it('names a behaviour test for every count and owner bound, and only for those', () => {
		expect(new Set(Object.keys(PINNED_BY))).toStrictEqual(writer_bound_kinds())
	})

	it.each(Object.entries(PINNED_BY))('finds the test pinning %s', (_kind, [file, test]) => {
		expect(readFileSync(file, 'utf8')).toContain(`it('${test}'`)
	})
})

// joshuafolkken/kit#9388: a store outside run-state names the module bounding it, or the Issue owning it.
const OUTSIDE_STORE_NAMES = [
	'.josh/tmp/',
	'~/.claude/josh/sounds',
	'IndexedDB josh-run-board-sounds',
	'node_modules/.cache/kit-josh-compile',
	'node_modules/.cache/kit-hook-compile',
]

describe('durable_state_root.OUTSIDE_STORE', () => {
	it('declares every store outside run-state', () => {
		expect(durable_state_root.OUTSIDE_STORE.map((store) => store.path)).toStrictEqual(
			OUTSIDE_STORE_NAMES,
		)
	})

	it.each(durable_state_root.OUTSIDE_STORE.map((store) => [store.path, store] as const))(
		'names the bound of %s',
		(_name, store) => {
			if (store.bound === 'none') {
				expect(Number.isSafeInteger(store.owner_issue) && store.owner_issue > 0).toBe(true)
			} else {
				expect(existsSync(store.source)).toBe(true)
			}
		},
	)
})

describe('durable_state_root.state_root', () => {
	it('places the records in the run-state entry of the common git directory', () => {
		expect(durable_state_root.state_root(undefined, common_git_directory)).toBe(
			path.join(COMMON, durable_state_root.STATE_DIRECTORY, 'run-state'),
		)
	})

	it('moves them beneath a temp-root override', () => {
		expect(durable_state_root.state_root('/override', common_git_directory)).toBe(
			path.join('/override', 'josh-state'),
		)
	})

	it('falls back to the temp root outside a repository', () => {
		expect(durable_state_root.state_root(undefined, outside_repository)).toBe(PLATFORM_TEMP_ROOT)
	})
})
