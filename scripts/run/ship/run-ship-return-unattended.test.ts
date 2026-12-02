import { beforeEach, describe, expect, it, vi } from 'vitest'

const find_lane_mock = vi.hoisted(() => vi.fn())
const relaunch_mock = vi.hoisted(() => vi.fn())
const park_unattended_mock = vi.hoisted(() => vi.fn())
const repository_mock = vi.hoisted(() => vi.fn())
const offer_mock = vi.hoisted(() => vi.fn())

vi.mock('#scripts/run/event/run-event-stream-emit', () => ({
	run_event_stream_emit: { emit: async (): Promise<void> => undefined },
}))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: (): boolean => false },
}))
vi.mock('#scripts/lane/lane-registry', () => ({
	lane_registry: { find_open_lane: find_lane_mock },
}))
vi.mock('#scripts/lane/lane-relaunch', () => ({ lane_relaunch: { relaunch: relaunch_mock } }))
vi.mock('#scripts/git/changed-paths', () => ({
	changed_paths: { read_changed_paths: async (): Promise<Array<string>> => [] },
}))
vi.mock('./run-ship-probe', () => ({
	run_ship_probe: {
		read_review_stale: async (): Promise<boolean> => false,
		repository_directory: repository_mock,
	},
}))
vi.mock('./run-ship-detach', () => ({ run_ship_detach: { mark_stop: vi.fn() } }))
vi.mock('./run-ship-waiter', () => ({ run_ship_waiter: { offer: offer_mock } }))
vi.mock('./run-ship-relaunch-cap', () => ({
	run_ship_relaunch_cap: { park_unattended: park_unattended_mock },
}))

const { run_ship_return } = await import('./run-ship-return')

// joshuafolkken/kit#9308: a `run:handoff` or interactive run's session ended at the detach, so a stop only
// recorded reached nobody — it now parks at once, unless a session still waits on the ship.

const ISSUE = '9308'
const RESUME = { title: `Park an unattended stop #${ISSUE}`, flags: [], is_review: true }
const OUTPUT = 'FAIL scripts/run/ship/run-ship.test.ts'

beforeEach(() => {
	find_lane_mock.mockReset()
	relaunch_mock.mockReset()
	park_unattended_mock.mockReset().mockResolvedValue(true)
	repository_mock.mockReset().mockResolvedValue('/repository')
	offer_mock.mockReset().mockResolvedValue(false)
	vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
})

describe('run_ship_return.return_control outside a dispatched lane child', () => {
	it('parks the issue at once with the stage and cause, and relaunches nothing', async () => {
		expect(await run_ship_return.return_control(ISSUE, 'gate', RESUME, OUTPUT)).toBe('parked')
		expect(park_unattended_mock).toHaveBeenCalledWith(ISSUE, {
			reason: 'gate',
			stop: { stage: 'gate', cause: 'check' },
			blocked: undefined,
		})
		expect(find_lane_mock).not.toHaveBeenCalled()
		expect(relaunch_mock).not.toHaveBeenCalled()
	})

	it('hands the stop to a session still waiting on the ship and parks nothing', async () => {
		offer_mock.mockResolvedValue(true)

		expect(await run_ship_return.return_control(ISSUE, 'gate', RESUME, OUTPUT)).toBe('returned')
		expect(park_unattended_mock).not.toHaveBeenCalled()
	})

	it('leaves the stop recorded where the park label was refused', async () => {
		park_unattended_mock.mockResolvedValue(false)

		expect(await run_ship_return.return_control(ISSUE, 'gate', RESUME, OUTPUT)).toBe('recorded')
	})
})
