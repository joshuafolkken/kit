import type { JoshResult } from '#scripts/josh/josh-run'
import { describe, expect, it } from 'vitest'
import { backlog_drive_after_merge, type ParkPorts } from './backlog-drive-after-merge'
import { backlog_drive_latest, type LatestPorts } from './backlog-drive-latest'
import { backlog_drive_launch } from './backlog-drive-launch'

const ISSUE = '9440'
const OWN_STASH = backlog_drive_launch.issue_latest_stash(ISSUE)
const FAILED_STASH = backlog_drive_latest.failed_stash(ISSUE)
const OWED_NOW = { JOSH_LATEST_MAX_AGE_HOURS: '0.0001' }
const LATEST = 'latest:if-required'
const STASH_PUSH = 'stash:push'
const KEPT = 'required\ndevEngines: kept\n✔ overrides unchanged since HEAD\noverrides: keep'
const RESTORE =
	'required\ndevEngines: unchanged\noverrides: restore (package.json changed since HEAD)'
const STASHED = `stashed\nStashed as "${OWN_STASH}".`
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

interface Call {
	argv: ReadonlyArray<string>
	environment: Record<string, string> | undefined
}

interface Primary {
	is_clean: boolean
	is_free: boolean
}

interface Runs {
	ports: LatestPorts
	calls: Array<Call>
}

const READY: Primary = { is_clean: true, is_free: true }

function runs(results: ReadonlyArray<JoshResult>, primary: Primary = READY): Runs {
	const calls: Array<Call> = []
	const queue = [...results]

	async function run(
		argv: ReadonlyArray<string>,
		environment?: Record<string, string>,
	): Promise<JoshResult> {
		calls.push({ argv, environment })

		return queue.shift() ?? { code: 0, out: '' }
	}

	const ports: LatestPorts = {
		run,
		is_clean: async () => primary.is_clean,
		is_free: async () => primary.is_free,
	}

	return { ports, calls }
}

describe('backlog_drive_latest.update', () => {
	it('updates, then stashes under the Issue own stash name (ac-dbc85a6d)', async () => {
		const { ports, calls } = runs([
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
		])

		await expect(backlog_drive_latest.update(ISSUE, ports)).resolves.toBe(true)
		expect(calls).toStrictEqual([
			{ argv: [LATEST], environment: OWED_NOW },
			{ argv: [STASH_PUSH, OWN_STASH], environment: undefined },
		])
	})

	it('stashes a restore verdict aside for a person (ac-d18b3bfb)', async () => {
		const { ports, calls } = runs([{ code: 0, out: RESTORE }])

		await expect(backlog_drive_latest.update(ISSUE, ports)).resolves.toBe(false)
		expect(calls.map((call) => call.argv)).toStrictEqual([[LATEST], [STASH_PUSH, FAILED_STASH]])
	})

	it.each([
		['a dirty primary checkout', { is_clean: false, is_free: true }],
		['an existing stash for the Issue', { is_clean: true, is_free: false }],
	])('never updates on %s', async (_name, primary) => {
		const { ports, calls } = runs([{ code: 0, out: KEPT }], primary)

		await expect(backlog_drive_latest.update(ISSUE, ports)).resolves.toBe(false)
		expect(calls).toStrictEqual([])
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
		await expect(backlog_drive_latest.update(ISSUE, runs(results).ports)).resolves.toBe(false)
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

function park_ports(is_updated: boolean, calls: Array<ReadonlyArray<string>>): ParkPorts {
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

		const resolved = backlog_drive_after_merge.resolve(ISSUE, park_ports(true, calls))

		await expect(resolved).resolves.toBe(true)
		expect(calls.map((argv) => argv.slice(0, 2))).toStrictEqual([
			['issue:comment', ISSUE],
			['run:park', ISSUE],
		])
	})

	it('leaves the park for a person when the update does not land', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		const resolved = backlog_drive_after_merge.resolve(ISSUE, park_ports(false, calls))

		await expect(resolved).resolves.toBe(false)
		expect(calls).toStrictEqual([])
	})
})
