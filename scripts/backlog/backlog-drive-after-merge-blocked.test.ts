import type { MergeResult } from '#scripts/run/merge/run-merge-cli'
import { describe, expect, it, vi } from 'vitest'
import { backlog_drive_after_merge, type ParkPorts } from './backlog-drive-after-merge'
import { backlog_drive_retry } from './backlog-drive-retry'

vi.mock('./backlog-drive-retry', () => ({
	backlog_drive_retry: { after_merge: vi.fn(async () => undefined) },
}))

vi.mock('./backlog-drive-named', () => ({
	backlog_drive_named: { mark_done: vi.fn(async () => undefined) },
}))

const ISSUE = '9443'
const CARRIER = '9441'
const OWNER = '4242'
const FAILED = 1
const TRIAGE = 'backlog:triage'
const COMMENT = 'issue:comment'
const PARK = 'run:park'

const BLOCKED_PARK = [
	'### 選択肢',
	`1. Wait on #${CARRIER}, which carries the advisory fix`,
	'   - 層: A',
	`   - 必要な権限: 親（backlog:triage --apply ${ISSUE} --blocked-by ${CARRIER}）`,
	'2. Build it now',
	'   - 層: B',
	'   - 必要な権限: なし',
	'',
	'### 推奨',
	`1 #${CARRIER} already removes the cause`,
].join('\n')

function ports(calls: Array<ReadonlyArray<string>>, code = 0): ParkPorts {
	return {
		bodies: async () => [BLOCKED_PARK],
		run: async (argv) => {
			calls.push(argv)

			return argv[0] === TRIAGE ? code : 0
		},
		notify: async () => undefined,
		update: async () => false,
	}
}

function merged(): MergeResult {
	return { token: '', code: 0, is_offer: true, outcome: 'merged' }
}

// joshuafolkken/kit#9443: a park whose cause another in-flight Issue carries waits on it, and that
// Issue's merge requeues it.
describe('backlog_drive_after_merge.resolve on a wait the park recommends', () => {
	it('records the wait, then the decision, then clears the park (ac-db5b37b7)', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		await expect(backlog_drive_after_merge.resolve(ISSUE, ports(calls))).resolves.toBe(true)
		expect(calls.map((argv) => argv.slice(0, 5))).toStrictEqual([
			[TRIAGE, '--apply', ISSUE, '--blocked-by', CARRIER],
			[COMMENT, ISSUE, '--body', expect.any(String)],
			[PARK, ISSUE, '--clear'],
		])
	})

	it('leaves the park for a person when the wait is not recorded', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		await expect(backlog_drive_after_merge.resolve(ISSUE, ports(calls, FAILED))).resolves.toBe(
			false,
		)
		expect(calls.map((argv) => argv[0])).toStrictEqual([TRIAGE])
	})

	it("requeues the waiting Issue on the carrier's merge (ac-db5b37b7)", async () => {
		await backlog_drive_after_merge.after_merge(CARRIER, merged(), OWNER, ports([]))

		expect(vi.mocked(backlog_drive_retry.after_merge)).toHaveBeenCalledWith(Number(CARRIER))
	})
})

// joshuafolkken/kit#9485: the idle sweep's scope takes a park's own recommendation only.
const UNRECOMMENDED_PARK = BLOCKED_PARK.replace(
	`1 #${CARRIER} already removes the cause`,
	'推奨なし — both options trade speed for scope',
)
const NEUTRAL_PARK = BLOCKED_PARK.replace(
	`親（backlog:triage --apply ${ISSUE} --blocked-by ${CARRIER}）`,
	'親（behavior-neutral scripts/a.test.ts docs/b.md）',
)
const ROUND_PARK = BLOCKED_PARK.replace(
	`親（backlog:triage --apply ${ISSUE} --blocked-by ${CARRIER}）`,
	'親（pnpm josh run:park 9443 --clear）',
)

function park_ports(park: string, calls: Array<ReadonlyArray<string>>): ParkPorts {
	return { ...ports(calls), bodies: async () => [park] }
}

describe('backlog_drive_after_merge.resolve by scope', () => {
	it('leaves a park with no recommendation under the recommended scope', async () => {
		const calls: Array<ReadonlyArray<string>> = []
		const scoped = park_ports(UNRECOMMENDED_PARK, calls)

		await expect(backlog_drive_after_merge.resolve(ISSUE, scoped, 'recommended')).resolves.toBe(
			false,
		)
		expect(calls).toStrictEqual([])
	})

	it('takes the default pick of a park with no recommendation under any scope', async () => {
		const calls: Array<ReadonlyArray<string>> = []

		await expect(
			backlog_drive_after_merge.resolve(ISSUE, park_ports(UNRECOMMENDED_PARK, calls)),
		).resolves.toBe(true)
	})

	it('decides a recommended behavior-neutral change with no command run (ac-7d2c0ee3)', async () => {
		const calls: Array<ReadonlyArray<string>> = []
		const scoped = park_ports(NEUTRAL_PARK, calls)

		await expect(backlog_drive_after_merge.resolve(ISSUE, scoped, 'recommended')).resolves.toBe(
			true,
		)
		expect(calls.map((argv) => argv[0])).toStrictEqual([COMMENT, PARK])
	})

	it('names no issue busy while no josh latest runs in the background', () => {
		expect(backlog_drive_after_merge.is_busy(ISSUE)).toBe(false)
	})
})

// joshuafolkken/kit#9551: the round is granted by the park's own `run:park --clear`, no command first.
describe('backlog_drive_after_merge.resolve on a final review round the park recommends', () => {
	it('records the decision, then clears the park (ac-7cdef8eb)', async () => {
		const calls: Array<ReadonlyArray<string>> = []
		const scoped = park_ports(ROUND_PARK, calls)

		await expect(backlog_drive_after_merge.resolve(ISSUE, scoped, 'recommended')).resolves.toBe(
			true,
		)
		expect(calls.map((argv) => argv.slice(0, 3))).toStrictEqual([
			[COMMENT, ISSUE, '--body'],
			[PARK, ISSUE, '--clear'],
		])
	})
})
