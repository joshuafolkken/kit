import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_seat_fixture } from './lane-seat-fixture'

interface ResumeSite {
	cwd: string
	labels: () => Promise<ReadonlyArray<string> | undefined>
}

const launch_mock = vi.hoisted(() => vi.fn())
const read_labels_mock = vi.hoisted(() => vi.fn<() => Promise<Array<string>>>())
const resume_argv_mock = vi.hoisted(() =>
	vi.fn<(invocation: string, profile: unknown, phase: string, site: ResumeSite) => unknown>(() => ({
		kind: 'argv',
		argv: { command: 'claude', args: [] },
		profile: undefined,
	})),
)

vi.mock('#scripts/agent/agent-argv', () => ({ agent_argv: { resume_argv: resume_argv_mock } }))
vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { read_label_names: read_labels_mock },
}))
vi.mock('#scripts/run/detached-launch', () => ({ detached_launch: { launch: launch_mock } }))
vi.mock('./lane-dispatch-log', () => ({
	lane_dispatch_log: { default_log_path: () => '/lanes/2428/lane.log' },
}))

const { lane_relaunch } = await import('./lane-relaunch')
const { run_ship_detach } = await import('#scripts/run/ship/run-ship-detach')

const ISSUE = '2428'
const LANE = { issue: ISSUE, directory: '/lanes/2428', profile: undefined }

beforeEach(lane_seat_fixture.mock_start)

// joshuafolkken/kit#2428: the detached supervisor relaunches the lane child, and the child inherits the
// supervisor's environment — its supervised mark must not survive, or the child's own in-turn ship
// failure would relaunch a second child beside it.
describe('lane_relaunch.relaunch', () => {
	it('keeps the lane child mark and drops the ship supervisor mark', async () => {
		launch_mock.mockReturnValue({ kind: 'launched', pid: 1 })

		await lane_relaunch.relaunch(LANE as never, 'fullrun #2428', 'implementation', vi.fn())

		const [request] = (launch_mock.mock.calls[0] ?? []) as ReadonlyArray<{
			env: Record<string, string | undefined>
		}>

		expect(request?.env).toHaveProperty(run_ship_detach.SUPERVISED_KEY, undefined)
		expect(request?.env['JOSH_LANE_CHILD']).toBe(ISSUE)
	})
})

// joshuafolkken/kit#2484: `run:cut` and the `run:merge` cut fallback share one resume relaunch and one
// OpenAI-lane predicate rather than each spelling its own.
describe('lane_relaunch.resume and is_openai_lane', () => {
	it('relaunches with the resume prompt, still ending with the bare fullrun invocation', async () => {
		launch_mock.mockReset().mockReturnValue({ kind: 'launched', pid: 1 })

		await expect(lane_relaunch.resume(LANE as never, 'pre-gate', vi.fn())).resolves.toMatchObject({
			kind: 'launched',
		})
		expect(resume_argv_mock.mock.calls.at(-1)?.[0]).toMatch(/fullrun #2428$/u)
	})

	// joshuafolkken/kit#7354: the ship-phase cap reads the lane Issue's labels, and only when asked.
	it('hands resume_argv the lane directory and a reader of the lane Issue labels', async () => {
		launch_mock.mockReset().mockReturnValue({ kind: 'launched', pid: 1 })
		// `mock_start` answers the same read with no labels, so this test's answer is set after it.
		read_labels_mock.mockReset().mockResolvedValue(['haiku'])

		await lane_relaunch.resume(LANE as never, 'pre-gate', vi.fn())
		const site = resume_argv_mock.mock.calls.at(-1)?.[3]

		expect(site?.cwd).toBe(LANE.directory)
		expect(read_labels_mock).not.toHaveBeenCalled()
		await expect(site?.labels()).resolves.toEqual(['haiku'])
		expect(read_labels_mock).toHaveBeenCalledWith(ISSUE)
	})

	it('reads an OpenAI profile as an OpenAI lane and any other as not', () => {
		const openai = { ...LANE, profile: { provider: 'openai' } }

		expect(lane_relaunch.is_openai_lane(openai as never)).toBe(true)
		expect(lane_relaunch.is_openai_lane(LANE as never)).toBe(false)
	})
})
