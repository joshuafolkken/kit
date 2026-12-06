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
			['issue:comment', ISSUE, '--body', expect.any(String)],
			['run:park', ISSUE, '--clear'],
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
