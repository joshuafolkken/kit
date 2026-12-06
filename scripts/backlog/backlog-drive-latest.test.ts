import type { JoshResult } from '#scripts/josh/josh-run'
import type { MergeResult } from '#scripts/run/merge/run-merge-cli'
import { describe, expect, it, vi } from 'vitest'
import { backlog_drive_after_merge, type ParkPorts } from './backlog-drive-after-merge'
import { backlog_drive_latest, type LatestPorts } from './backlog-drive-latest'
import { backlog_drive_launch } from './backlog-drive-launch'
import { backlog_drive_named } from './backlog-drive-named'

vi.mock('./backlog-drive-retry', () => ({
	backlog_drive_retry: { after_merge: vi.fn(async () => undefined) },
}))

vi.mock('./backlog-drive-named', () => ({
	backlog_drive_named: { mark_done: vi.fn(async () => undefined) },
}))

const ISSUE = '9440'
const OTHER = '9441'
const OWNER = '4242'
const OFFLINE = 'network down'
const COMMENT = 'issue:comment'
const DECIDED = [
	[COMMENT, ISSUE],
	['run:park', ISSUE],
]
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
const LOCK_FILE = 'pnpm-lock.yaml'
const PROVENANCE = [
	backlog_drive_latest.PROVENANCE_HEADING,
	'',
	`- stash: \`${OWN_STASH}\``,
	'- command: `josh latest`',
	'- files:',
	`  - \`${LOCK_FILE}\``,
	'- verdicts:',
	'  - `overrides: keep`',
	'  - `devEngines: kept`',
]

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
		files: async () => [LOCK_FILE],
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
		expect(calls.slice(0, 2)).toStrictEqual([
			{ argv: [LATEST], environment: OWED_NOW },
			{ argv: [STASH_PUSH, OWN_STASH], environment: undefined },
		])
	})
})

describe('backlog_drive_latest.update provenance', () => {
	it('comments the stash provenance on the Issue for the relaunched child (ac-92e8df71)', async () => {
		const { ports, calls } = runs([
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
		])

		await backlog_drive_latest.update(ISSUE, ports)
		const [command, issue, flag, body] = calls.at(-1)?.argv ?? []

		expect([command, issue, flag]).toStrictEqual([COMMENT, ISSUE, '--body'])
		expect(body?.split('\n')).toStrictEqual(PROVENANCE)
	})

	it('comments no provenance when the update is not stashed', async () => {
		const { ports, calls } = runs([{ code: 0, out: RESTORE }])

		await backlog_drive_latest.update(ISSUE, ports)

		expect(calls.map((call) => call.argv[0])).not.toContain(COMMENT)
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

// An update that ends once the test opens the gate.
async function open(gate: { is_open: boolean }): Promise<boolean> {
	await vi.waitUntil(() => gate.is_open)

	return true
}

function merged(): MergeResult {
	return { token: '', code: 0, is_offer: true, outcome: 'merged' }
}

function parked(): MergeResult {
	return { token: '', code: 0, is_offer: true, outcome: 'parked' }
}

describe('backlog_drive_after_merge.after_merge while josh latest runs', () => {
	it('collects another lane before the update ends (ac-cf3e83fb)', async () => {
		const calls: Array<ReadonlyArray<string>> = []
		const gate = { is_open: false }
		const ports: ParkPorts = { ...park_ports(true, calls), update: async () => await open(gate) }

		await backlog_drive_after_merge.after_merge(ISSUE, parked(), OWNER, ports)
		await backlog_drive_after_merge.after_merge(OTHER, merged(), OWNER, ports)

		expect(vi.mocked(backlog_drive_named.mark_done)).toHaveBeenCalledWith(OTHER, merged(), OWNER)
		expect(calls).toStrictEqual([])

		gate.is_open = true
		await backlog_drive_after_merge.settled()

		expect(calls.map((argv) => argv.slice(0, 2))).toStrictEqual(DECIDED)
	})

	it('leaves the parked lane to the decision when the update lands', async () => {
		await backlog_drive_after_merge.after_merge(ISSUE, parked(), OWNER, park_ports(true, []))
		await backlog_drive_after_merge.settled()

		expect(vi.mocked(backlog_drive_named.mark_done)).not.toHaveBeenCalledWith(
			ISSUE,
			parked(),
			OWNER,
		)
	})

	it('finishes the parked lane when the update does not land', async () => {
		const ports = park_ports(false, [])

		await backlog_drive_after_merge.after_merge(ISSUE, parked(), OWNER, ports)
		await backlog_drive_after_merge.settled()

		expect(vi.mocked(backlog_drive_named.mark_done)).toHaveBeenCalledWith(ISSUE, parked(), OWNER)
	})
})

describe('backlog_drive_after_merge.after_merge when josh latest throws', () => {
	it('reports the error on stderr and does not reject the collection', async () => {
		const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
		const ports: ParkPorts = {
			...park_ports(true, []),
			update: async () => {
				throw new Error(OFFLINE)
			},
		}

		await backlog_drive_after_merge.after_merge(ISSUE, parked(), OWNER, ports)
		await backlog_drive_after_merge.settled()

		expect(write).toHaveBeenCalledWith(expect.stringContaining(OFFLINE))
		write.mockRestore()
	})
})

describe('backlog_drive_latest.update on overlapping requests', () => {
	it('runs josh latest once for the same Issue (ac-f30d21d0)', async () => {
		const { ports, calls } = runs([
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
		])

		const results = await Promise.all([
			backlog_drive_latest.update(ISSUE, ports),
			backlog_drive_latest.update(ISSUE, ports),
		])

		expect(results).toStrictEqual([true, true])
		expect(calls.filter((call) => call.argv[0] === LATEST)).toHaveLength(1)
	})

	it('queues another Issue behind the running update', async () => {
		const { ports, calls } = runs([
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
			{ code: 0, out: '' },
			{ code: 0, out: KEPT },
			{ code: 0, out: STASHED },
		])

		await Promise.all([
			backlog_drive_latest.update(ISSUE, ports),
			backlog_drive_latest.update(OTHER, ports),
		])

		expect(calls.map((call) => call.argv[0])).toStrictEqual([
			LATEST,
			STASH_PUSH,
			COMMENT,
			LATEST,
			STASH_PUSH,
			COMMENT,
		])
	})
})

describe('backlog_drive_after_merge.resolve on a josh latest park', () => {
	it('records the decision and clears the park once the update is stashed', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		const resolved = backlog_drive_after_merge.resolve(ISSUE, park_ports(true, calls))

		await expect(resolved).resolves.toBe(true)
		expect(calls.map((argv) => argv.slice(0, 2))).toStrictEqual(DECIDED)
	})

	it('leaves the park for a person when the update does not land', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		const resolved = backlog_drive_after_merge.resolve(ISSUE, park_ports(false, calls))

		await expect(resolved).resolves.toBe(false)
		expect(calls).toStrictEqual([])
	})
})
