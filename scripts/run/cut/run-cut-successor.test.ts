import { git_command } from '#scripts/git/git-command'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { lane_await } from '#scripts/lane/lane-await'
import { run_hold, type RunHold, type SessionOwner } from '#scripts/run/hold/run-hold'
import {
	PROCESS_ALIVE,
	PROCESS_NONE,
	PROCESS_UNKNOWN,
	type ProcessTrace,
} from '#scripts/run/liveness/run-liveness'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_cut } from './run-cut'
import { run_cut_cli_fixture } from './run-cut-cli-fixture'
import { run_cut_report } from './run-cut-report'
import { run_cut_resume } from './run-cut-resume'

// joshuafolkken/kit#9267, over real cut and hold files: a cut its successor adopted is taken over only
// once that successor is confirmed to have exited.

const { ISSUE, BRANCH, REPOSITORY, target, state, verdict, existing_cut } = run_cut_cli_fixture
const { HANDED_OFF_VERDICT, RESUME_VERDICT, STALE_VERDICT } = run_cut_report
const GONE: SessionOwner = { owner_pid: 2_147_483_646, owner_start: 'gone' }
const OTHER_ISSUE = '9999'
const OTHER_BRANCH = 'another-branch'
const HOLD_TARGET = run_hold.hold_path(REPOSITORY)

const commit_count = vi.fn<typeof git_command.commit_count_beyond>()
const trace = vi.fn<typeof lane_await.other_process_trace>()

run_cut_cli_fixture.install()

function live(): SessionOwner {
	return { owner_pid: process.ppid, owner_start: process_identity.read_start(process.ppid) }
}

function write_hold(fields: Partial<RunHold> = {}): void {
	stamp_file.replace_stamp(HOLD_TARGET, {
		issue: ISSUE,
		taken_at: new Date().toISOString(),
		pid: 1,
		is_fullrun: true,
		is_single_in_lane: true,
		...GONE,
		...fields,
	})
}

async function resume(): Promise<string> {
	await run_cut_resume.resume(target(), ISSUE)

	return verdict()
}

// A successor adopted the cut, then the hold is left as the case describes.
async function adopted(fields: Partial<RunHold> = {}): Promise<void> {
	existing_cut()
	await resume()
	write_hold(fields)
}

function stored_flag(): boolean | undefined {
	const read = run_cut.read_cut(target())

	return 'cut' in read ? read.cut.is_handed_off : undefined
}

beforeEach(() => {
	vi.spyOn(lane_await, 'other_process_trace').mockImplementation(
		trace.mockResolvedValue(PROCESS_NONE),
	)
	vi.spyOn(git_command, 'default_branch_reference').mockResolvedValue('origin/main')
	vi.spyOn(git_command, 'commit_count_beyond').mockImplementation(commit_count.mockResolvedValue(0))
	vi.spyOn(run_hold, 'session_owner').mockReturnValue(live())
})

afterEach(() => {
	run_hold.release_hold(HOLD_TARGET)
})

describe('a cut whose successor has exited', () => {
	it('is taken over, and the new owner is then protected', async () => {
		await adopted()

		expect(await resume()).toBe(RESUME_VERDICT)
		expect(stored_flag()).toBe(false)
		expect(await resume()).toBe(HANDED_OFF_VERDICT)
	})

	it('is taken over on a clean tree whose work is committed', async () => {
		await adopted()
		state.mockResolvedValue({ branch: BRANCH, is_dirty: false, is_held: true })
		commit_count.mockResolvedValue(2)

		expect(await resume()).toBe(RESUME_VERDICT)
	})

	it.each([
		['a clean tree with no commit', { branch: BRANCH, is_dirty: false, is_held: true }],
		['another branch', { branch: OTHER_BRANCH, is_dirty: true, is_held: true }],
	])('is refused as stale on %s', async (_name, current) => {
		await adopted()
		state.mockResolvedValue(current)

		expect(await resume()).toBe(STALE_VERDICT)
	})

	it('is refused as stale when the commits cannot be counted', async () => {
		await adopted()
		state.mockResolvedValue({ branch: BRANCH, is_dirty: false, is_held: true })
		commit_count.mockRejectedValue(new Error('no count'))

		expect(await resume()).toBe(STALE_VERDICT)
	})
})

describe('a cut whose successor may still be alive', () => {
	it.each<[string, Partial<RunHold>]>([
		['its owner is alive', live()],
		['its ship is alive', { ship_pid: live().owner_pid, ship_start: live().owner_start }],
		['no owner is recorded', { owner_pid: undefined, owner_start: undefined }],
		['the hold is not a single run in a lane', { is_single_in_lane: undefined }],
		['the hold is another issue’s', { issue: OTHER_ISSUE }],
	])('stays handed off when %s', async (_name, fields) => {
		await adopted(fields)

		expect(await resume()).toBe(HANDED_OFF_VERDICT)
	})

	it.each<ProcessTrace>([PROCESS_ALIVE, PROCESS_UNKNOWN])(
		'stays handed off when the process table answers %s',
		async (answer) => {
			await adopted()
			trace.mockResolvedValue(answer)

			expect(await resume()).toBe(HANDED_OFF_VERDICT)
		},
	)

	it('stays handed off when no hold is left', async () => {
		await adopted()
		run_hold.release_hold(HOLD_TARGET)

		expect(await resume()).toBe(HANDED_OFF_VERDICT)
	})
})
