import { git_directory } from '#scripts/discovery/git-directory'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { run_board_records } from '#scripts/run/board/run-board-records'
import { run_board_single } from '#scripts/run/board/run-board-single'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_hold, type RunHold } from '#scripts/run/hold/run-hold'
import { run_hold_owner } from '#scripts/run/hold/run-hold-owner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_cut } from './run-cut'
import { run_cut_cli } from './run-cut-cli'
import { run_cut_cli_fixture } from './run-cut-cli-fixture'

// joshuafolkken/kit#9238: a cut, its resume and the board's read over one real hold file.

const { ISSUE, existing_cut, printed_errors, verdict } = run_cut_cli_fixture
const WRITE_FAILURE = 'disk full'
const LIVE_OWNER = `(pid ${String(process.ppid)})`
const GONE_PID = 2_147_483_646
const GONE_START = 'gone'
const MISSING_DIRECTORY = 'missing fixture directory'

run_cut_cli_fixture.install()

async function lane_git_directory(): Promise<string> {
	const directory = await run_cut.worktree_directory()
	if (directory === undefined) throw new Error(MISSING_DIRECTORY)

	return directory
}

// The single run's hold as its first, now ended, child left it.
function first_hold(): RunHold {
	return {
		issue: ISSUE,
		taken_at: new Date().toISOString(),
		pid: GONE_PID,
		is_fullrun: true,
		is_single_in_lane: true,
		owner_pid: GONE_PID,
		owner_start: GONE_START,
	}
}

// The same hold, owned by another process that still runs.
function live_hold(): RunHold {
	const owner_start = process_identity.read_start(process.ppid)

	return { ...first_hold(), owner_pid: process.ppid, owner_start }
}

beforeEach(async () => {
	const lane = await lane_git_directory()
	const own = process_identity.own_fields()

	vi.spyOn(run_hold, 'session_owner').mockReturnValue({
		owner_pid: own.pid,
		owner_start: own.process_start,
	})
	vi.spyOn(run_carry, 'repository_directory').mockResolvedValue(`${lane}-shared`)
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(lane)
	vi.spyOn(run_board_records, 'read_records').mockReturnValue([
		{ issue: ISSUE, state: 'open', changed_at: new Date().toISOString(), changed_by: 'lane:open' },
	])
})

// The fixture attaches its spies once and restores them itself; restored here, a later case would cut
// and resume the real tree.
afterEach(async () => {
	run_hold.release_hold(run_hold.hold_path(await lane_git_directory()))
})

describe('a single run resumed after a cut', () => {
	it('moves the hold to the resumed child and draws the run once', async () => {
		const path = run_hold.hold_path(await lane_git_directory())
		const before = first_hold()

		stamp_file.replace_stamp(path, before)
		existing_cut()
		expect(await run_board_single.spans_here(false)).toBeUndefined()

		await run_cut_cli.run(['--resume', ISSUE])

		expect(verdict()).toBe(run_cut_cli.RESUME_VERDICT)
		expect(await run_board_single.spans_here(false)).toHaveLength(1)
		expect(run_hold.read_hold(path)).toMatchObject({
			kind: 'held',
			hold: { ...before, ...run_hold.session_owner() },
		})
	})
})

describe('a cut taken by a session that does not own the hold', () => {
	it('is resumed while the owner it found still runs', async () => {
		const path = run_hold.hold_path(await lane_git_directory())

		stamp_file.replace_stamp(path, live_hold())
		await expect(run_cut_cli.run([ISSUE])).resolves.toBe(0)

		await expect(run_cut_cli.run(['--resume', ISSUE])).resolves.toBe(0)
		expect(run_hold.read_hold(path)).toMatchObject({ hold: run_hold.session_owner() })
	})

	it('is refused when a live owner took the hold after it', async () => {
		const path = run_hold.hold_path(await lane_git_directory())

		stamp_file.replace_stamp(path, first_hold())
		await expect(run_cut_cli.run([ISSUE])).resolves.toBe(0)
		stamp_file.replace_stamp(path, live_hold())

		const taken = run_hold.read_hold(path)

		await expect(run_cut_cli.run(['--resume', ISSUE])).resolves.toBe(1)
		expect(printed_errors()).toContain(LIVE_OWNER)
		expect(run_hold.read_hold(path)).toStrictEqual(taken)
	})
})

describe('a resume that may not have the hold', () => {
	it('keeps the cut and the hold when another live run owns it', async () => {
		const lane = await lane_git_directory()
		const path = run_hold.hold_path(lane)

		stamp_file.replace_stamp(path, live_hold())
		existing_cut()
		const before = [run_hold.read_hold(path), run_cut.read_cut(run_cut.cut_path(lane))]

		await expect(run_cut_cli.run(['--resume', ISSUE])).resolves.toBe(1)
		expect(printed_errors()).toContain(LIVE_OWNER)

		expect([run_hold.read_hold(path), run_cut.read_cut(run_cut.cut_path(lane))]).toStrictEqual(
			before,
		)
	})

	it('puts the cut back and reports a failure when the hold cannot be written', async () => {
		const lane = await lane_git_directory()
		const path = run_hold.hold_path(lane)

		stamp_file.replace_stamp(path, first_hold())
		existing_cut()
		const before = [run_hold.read_hold(path), run_cut.read_cut(run_cut.cut_path(lane))]

		vi.spyOn(run_hold_owner, 'transfer').mockImplementationOnce(() => {
			throw new Error(WRITE_FAILURE)
		})

		await expect(run_cut_cli.run(['--resume', ISSUE])).resolves.toBe(1)
		expect(printed_errors()).toContain(WRITE_FAILURE)

		expect([run_hold.read_hold(path), run_cut.read_cut(run_cut.cut_path(lane))]).toStrictEqual(
			before,
		)
	})
})

describe('a single run whose child has ended', () => {
	it('is drawn once while its ship or a successor ship runs, and not after it', async () => {
		const path = run_hold.hold_path(await lane_git_directory())

		stamp_file.replace_stamp(path, first_hold())
		run_hold_owner.mark_ship(path, ISSUE)
		expect(await run_board_single.spans_here(false)).toHaveLength(1)

		stamp_file.replace_stamp(path, {
			...first_hold(),
			ship_pid: GONE_PID,
			ship_start: GONE_START,
		})
		expect(await run_board_single.spans_here(false)).toBeUndefined()

		run_hold_owner.mark_ship(path, ISSUE)
		expect(await run_board_single.spans_here(false)).toHaveLength(1)

		run_hold.release_hold(path)
		expect(await run_board_single.spans_here(false)).toBeUndefined()
	})
})
