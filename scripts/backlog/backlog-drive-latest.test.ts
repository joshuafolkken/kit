import type { JoshResult } from '#scripts/josh/josh-run'
import { describe, expect, it } from 'vitest'
import { backlog_drive_after_merge, type ParkPorts } from './backlog-drive-after-merge'
import { backlog_drive_latest, type LatestRunner } from './backlog-drive-latest'
import { backlog_drive_launch } from './backlog-drive-launch'

const ISSUE = '9440'
const KEPT = 'required\ndevEngines: kept\n✔ overrides unchanged since HEAD\noverrides: keep'
const RESTORE =
	'required\ndevEngines: unchanged\noverrides: restore (package.json changed since HEAD)'
const STASHED = `stashed\nStashed as "${backlog_drive_launch.LATEST_STASH_MESSAGE}".`
const FAILED = 1

const LATEST_PARK = [
	'### 選択肢',
	'1. Update the dependencies, then relaunch the lane',
	'   - 層: B',
	'   - 必要な権限: 親（josh latest）',
	'',
	'### 推奨',
	'1 the advisory is on main too',
].join('\n')

interface Runs {
	runner: LatestRunner
	calls: Array<ReadonlyArray<string>>
}

function runs(results: ReadonlyArray<JoshResult>): Runs {
	const calls: Array<ReadonlyArray<string>> = []
	const queue = [...results]

	async function runner(argv: ReadonlyArray<string>): Promise<JoshResult> {
		calls.push(argv)

		return queue.shift() ?? { code: 0, out: '' }
	}

	return { runner, calls }
}

describe('backlog_drive_latest.update', () => {
	it('updates, then stashes under the relaunch stash name (ac-dbc85a6d)', async () => {
		const { runner, calls } = runs([
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
		])

		await expect(backlog_drive_latest.update(runner)).resolves.toBe(true)
		expect(calls).toStrictEqual([
			['latest:if-required'],
			['stash:push', backlog_drive_launch.LATEST_STASH_MESSAGE],
		])
	})

	it('leaves a restore verdict to a person without stashing (ac-d18b3bfb)', async () => {
		const { runner, calls } = runs([{ code: 0, out: RESTORE }])

		await expect(backlog_drive_latest.update(runner)).resolves.toBe(false)
		expect(calls).toHaveLength(1)
	})
})

describe('backlog_drive_latest.update on a failure', () => {
	it.each([
		['a failed update', [{ code: FAILED, out: 'required' }]],
		['a skipped update', [{ code: 0, out: 'skip' }]],
		[
			'a clean tree',
			[
				{ code: 0, out: KEPT },
				{ code: 0, out: 'clean' },
			],
		],
		[
			'a failed stash',
			[
				{ code: 0, out: KEPT },
				{ code: FAILED, out: '' },
			],
		],
	])('leaves %s to a person (ac-711aba28)', async (_name, results) => {
		await expect(backlog_drive_latest.update(runs(results).runner)).resolves.toBe(false)
	})
})

describe('backlog_drive_latest.is_latest_pick', () => {
	it.each([
		[LATEST_PARK, true],
		[LATEST_PARK.replace('親（josh latest）', '親（issue:close）'), false],
		['no park', false],
	])('answers %#', (park, expected) => {
		expect(backlog_drive_latest.is_latest_pick(park)).toBe(expected)
	})
})

function ports(is_updated: boolean, calls: Array<ReadonlyArray<string>>): ParkPorts {
	return {
		bodies: async () => [LATEST_PARK],
		run: async (argv) => {
			calls.push(argv)

			return 0
		},
		notify: async () => undefined,
		update: async () => is_updated,
	}
}

describe('backlog_drive_after_merge.resolve on a josh latest park', () => {
	it('records the decision and clears the park once the update is stashed', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		await expect(backlog_drive_after_merge.resolve(ISSUE, ports(true, calls))).resolves.toBe(true)
		expect(calls.map((argv) => argv.slice(0, 2))).toStrictEqual([
			['issue:comment', ISSUE],
			['run:park', ISSUE],
		])
	})

	it('leaves the park for a person when the update does not land', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		await expect(backlog_drive_after_merge.resolve(ISSUE, ports(false, calls))).resolves.toBe(false)
		expect(calls).toStrictEqual([])
	})
})
