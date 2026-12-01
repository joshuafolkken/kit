import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_seat_fixture } from './lane-seat-fixture'

const launch_mock = vi.hoisted(() => vi.fn())
const hand_mock = vi.hoisted(() => vi.fn<(child: unknown) => string | undefined>())

vi.mock('#scripts/agent/agent-argv', () => ({
	agent_argv: {
		resume_argv: () => ({
			kind: 'argv',
			argv: { command: 'claude', args: [] },
			profile: undefined,
		}),
	},
}))
vi.mock('#scripts/run/detached-launch', () => ({ detached_launch: { launch: launch_mock } }))
vi.mock('#scripts/run/hold/run-hold-owner', () => ({
	run_hold_owner: { hand_to_launched: hand_mock },
}))
vi.mock('./lane-dispatch-log', () => ({
	lane_dispatch_log: { default_log_path: () => undefined },
}))

const { lane_relaunch } = await import('./lane-relaunch')

const ISSUE = '9238'
const DIRECTORY = '/lanes/9238'
const LANE = { issue: ISSUE, directory: DIRECTORY, profile: undefined }
const PHASE = 'pre-gate'
const CHILD_PID = 4242
const LAUNCHED = { kind: 'launched', pid: CHILD_PID }
const REFUSAL = 'held by another run'

beforeEach(() => {
	lane_seat_fixture.mock_start()
	launch_mock.mockReset().mockReturnValue(LAUNCHED)
	hand_mock.mockReset()
})

// joshuafolkken/kit#9238: a ship stop's child adopts no cut, so its launcher hands the hold over; a
// cut's successor takes the hold only once its resume is accepted.
describe('the hold across a relaunch', () => {
	it('is handed to the child a ship stop launched', async () => {
		const note = vi.fn()

		await lane_relaunch.relaunch(LANE as never, `fullrun #${ISSUE}`, PHASE, note)

		expect(hand_mock).toHaveBeenCalledExactlyOnceWith({
			directory: DIRECTORY,
			issue: ISSUE,
			pid: CHILD_PID,
		})
		expect(note).not.toHaveBeenCalled()
	})

	it('reports a refused hand-over and still answers launched', async () => {
		const note = vi.fn()

		hand_mock.mockReturnValue(REFUSAL)

		const result = await lane_relaunch.relaunch(LANE as never, `fullrun #${ISSUE}`, PHASE, note)

		expect(result).toStrictEqual(LAUNCHED)
		expect(note).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(REFUSAL))
	})

	it('is left alone when nothing was launched', async () => {
		launch_mock.mockReturnValue({ kind: 'failed', note: 'ENOENT' })

		await lane_relaunch.relaunch(LANE as never, `fullrun #${ISSUE}`, PHASE, vi.fn())

		expect(hand_mock).not.toHaveBeenCalled()
	})

	it('is left alone by the relaunch after a cut', async () => {
		await expect(lane_relaunch.resume(LANE as never, PHASE, vi.fn())).resolves.toStrictEqual(
			LAUNCHED,
		)

		expect(hand_mock).not.toHaveBeenCalled()
	})
})
