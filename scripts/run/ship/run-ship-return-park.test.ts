import { beforeEach, describe, expect, it, vi } from 'vitest'

const is_child_mock = vi.hoisted(() => vi.fn())
const relaunch_mock = vi.hoisted(() => vi.fn())
const request_mock = vi.hoisted(() => vi.fn())
const is_over_mock = vi.hoisted(() => vi.fn())
const park_mock = vi.hoisted(() => vi.fn())
const park_at_once_mock = vi.hoisted(() => vi.fn())
const is_repeated_mock = vi.hoisted(() => vi.fn())
const emit_mock = vi.hoisted(() => vi.fn())
const read_mock = vi.hoisted(() => vi.fn())
const ISSUE = vi.hoisted(() => '3999')
const LANE = vi.hoisted(() => ({ issue: ISSUE, directory: `/lanes/${ISSUE}`, profile: undefined }))

vi.mock('./run-ship-place', () => ({ run_ship_place: { await_place: vi.fn() } }))
vi.mock('./run-ship-relaunch-cap', () => ({
	run_ship_relaunch_cap: {
		is_over: is_over_mock,
		is_repeated: is_repeated_mock,
		park: park_mock,
		park_at_once: park_at_once_mock,
		park_unattended: vi.fn(),
	},
}))
vi.mock('./run-ship-probe', () => ({
	run_ship_probe: {
		read_review_stale: async (): Promise<boolean> => false,
		repository_directory: async (): Promise<undefined> => undefined,
	},
}))
vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: { emit: emit_mock },
}))
vi.mock('#scripts/git/git-spawn', () => ({ git_spawn: { read: read_mock } }))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: is_child_mock },
}))
vi.mock('#scripts/lane/lane-registry', () => ({
	lane_registry: { find_open_lane: async (): Promise<object> => LANE },
}))
vi.mock('#scripts/lane/lane-relaunch', () => ({ lane_relaunch: { relaunch: relaunch_mock } }))
vi.mock('#scripts/lane/lane-session-broker', () => ({
	lane_session_broker: { serving_session: (): undefined => undefined, request: request_mock },
}))
vi.mock('#scripts/git/changed-paths', () => ({
	changed_paths: { read_changed_paths: async (): Promise<Array<string>> => [] },
}))
vi.mock('node:timers/promises', () => ({ setTimeout: async (): Promise<void> => undefined }))

const { run_ship_return } = await import('./run-ship-return')
const { PR_CHECKS_TIMEOUT_MESSAGE } = await import('#scripts/gh/git-pr-checks')
const { RERUNS_SPENT_MESSAGE } = await import('#scripts/followup/followup-job-rerun')

const RESUME = { title: `Park a stopped ship #${ISSUE}`, flags: [], is_review: true }
const OUTPUT = 'FAIL scripts/run/ship/run-ship.test.ts'
const BLOCKED = 'BLOCKED: Checks missing'
const TIMED_OUT = `❌ Error: Timed out\n💡 Details: ${BLOCKED}`
const WAIT_TIMED_OUT = `❌ Error: ${PR_CHECKS_TIMEOUT_MESSAGE}\n💡 Details: ${BLOCKED}`
const HEAD = 'abc123'
const RED = '❌ Error: PR checks failed (failed checks: B, A).'

beforeEach(() => {
	is_child_mock.mockReset().mockReturnValue(true)
	relaunch_mock.mockReset().mockResolvedValue({ kind: 'launched', pid: 1 })
	request_mock.mockReset().mockResolvedValue({ is_success: true })
	is_over_mock.mockReset().mockResolvedValue(false)
	park_mock.mockReset().mockResolvedValue(true)
	park_at_once_mock.mockReset().mockResolvedValue(true)
	is_repeated_mock.mockReset().mockResolvedValue(false)
	emit_mock.mockReset().mockResolvedValue(undefined)
	read_mock.mockReset().mockResolvedValue(HEAD)
	vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
})

// joshuafolkken/kit#3999: a child that keeps stopping is parked past the cap rather than relaunched forever.
describe('run_ship_return.return_control past the ship-stop cap', () => {
	// joshuafolkken/kit#5780: with the block a timed-out merge wait logged as the park's cause.
	it('parks the issue for the stopped stage and relaunches nothing', async () => {
		is_over_mock.mockResolvedValue(true)

		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, TIMED_OUT)).toBe(
			'parked',
		)
		expect(is_over_mock).toHaveBeenCalledWith(ISSUE, 'followup')
		expect(park_mock).toHaveBeenCalledWith(ISSUE, {
			reason: 'followup',
			stop: { stage: 'followup', cause: 'check' },
			blocked: BLOCKED,
		})
		expect(relaunch_mock).not.toHaveBeenCalled()
		expect(request_mock).not.toHaveBeenCalled()
	})

	it('records the stop when the park label was refused', async () => {
		is_over_mock.mockResolvedValue(true)
		park_mock.mockResolvedValue(false)

		expect(await run_ship_return.return_control(ISSUE, 'gate', RESUME, OUTPUT)).toBe('recorded')
		expect(relaunch_mock).not.toHaveBeenCalled()
	})

	it('asks the cap only inside a dispatched lane child', async () => {
		is_child_mock.mockReturnValue(false)
		await run_ship_return.return_control(ISSUE, 'gate', RESUME, OUTPUT)

		expect(is_over_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#5775: a relaunch waits the same timeout on the same blocked merge, so a merge wait
// that timed out spent every relaunch of the cap before it parked.
describe('run_ship_return.return_control on a merge wait that timed out', () => {
	it('parks the issue at once, under the cap, and relaunches nothing', async () => {
		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, WAIT_TIMED_OUT)).toBe(
			'parked',
		)
		// joshuafolkken/kit#6864: the park carries the stop's stage and cause class.
		expect(park_at_once_mock).toHaveBeenCalledWith(ISSUE, {
			reason: 'followup',
			stop: { stage: 'followup', cause: 'timeout' },
			blocked: BLOCKED,
		})
		expect(park_mock).not.toHaveBeenCalled()
		expect(relaunch_mock).not.toHaveBeenCalled()
		expect(request_mock).not.toHaveBeenCalled()
	})

	it('records the timed-out stop when its park label was refused', async () => {
		park_at_once_mock.mockResolvedValue(false)
		const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, WAIT_TIMED_OUT)).toBe(
			'recorded',
		)
		expect(write).toHaveBeenCalledWith('no session took the stop, and the park label was refused\n')
		expect(relaunch_mock).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#6848: a relaunch meets the same CI outage, so a followup whose reruns ran out spent
// every relaunch of the cap before it parked.
describe('run_ship_return.return_control on CI-infrastructure reruns spent', () => {
	it('parks the issue at once on the CI infrastructure, and relaunches nothing', async () => {
		const spent = `❌ Error: ${RERUNS_SPENT_MESSAGE} (3 reruns; still failing: Detect E2E).`

		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, spent)).toBe('parked')
		expect(park_at_once_mock).toHaveBeenCalledWith(ISSUE, {
			reason: 'followup',
			stop: { stage: 'followup', cause: 'ci-infra' },
			blocked: undefined,
		})
		expect(is_over_mock).not.toHaveBeenCalled()
		expect(relaunch_mock).not.toHaveBeenCalled()
		expect(emit_mock.mock.calls[0]?.[2]).toStrictEqual({})
	})
})

// joshuafolkken/kit#9738: a relaunch re-runs nothing in CI, so a followup red on the same checks at the
// same head as the stop before it spent every relaunch of the cap before it parked.
describe('run_ship_return.return_control on the same red checks at the same head', () => {
	it('records the head and the sorted failed checks on the stop, and relaunches a first one', async () => {
		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, RED)).toBe('relaunched')
		expect(emit_mock.mock.calls[0]?.[2]).toStrictEqual({ signature: `${HEAD} A, B` })
		expect(park_at_once_mock).not.toHaveBeenCalled()
	})

	it('parks a repeat at once, under the cap, and relaunches nothing', async () => {
		is_repeated_mock.mockResolvedValue(true)

		expect(await run_ship_return.return_control(ISSUE, 'followup', RESUME, RED)).toBe('parked')
		expect(park_at_once_mock).toHaveBeenCalledWith(ISSUE, {
			reason: 'followup',
			stop: { stage: 'followup', cause: 'same-checks' },
			blocked: undefined,
		})
		expect(is_over_mock).not.toHaveBeenCalled()
		expect(relaunch_mock).not.toHaveBeenCalled()
	})

	it('records no signature when the head is unreadable', async () => {
		read_mock.mockRejectedValue(new Error('not a git repository'))
		await run_ship_return.return_control(ISSUE, 'followup', RESUME, RED)

		expect(emit_mock.mock.calls[0]?.[2]).toStrictEqual({})
	})
})
