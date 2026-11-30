import { git_directory } from '#scripts/discovery/git-directory'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_hold, type HoldRead, type RunHold, type SessionOwner } from './run-hold'
import { run_hold_block } from './run-hold-block'
import { run_hold_live } from './run-hold-live'
import { run_hold_owner } from './run-hold-owner'
import { run_hold_session } from './run-hold-session'

// joshuafolkken/kit#9238: what the hold's other readers answer once a resumed child owns it, and while
// only its detached ship is left, over a real hold file.

const ISSUE = '9238'
const OTHER_ISSUE = '9236'
const GONE_PID = 2_147_483_646
const GONE: SessionOwner = { owner_pid: GONE_PID, owner_start: 'gone' }
const LANE = temporary_directory('suite')('run-hold-owner-readers-')
const TARGET = run_hold.hold_path(LANE)

function this_process(): SessionOwner {
	const { pid, process_start } = process_identity.own_fields()

	return { owner_pid: pid, owner_start: process_start }
}

function first_hold(): RunHold {
	return {
		issue: ISSUE,
		taken_at: new Date().toISOString(),
		pid: 1,
		is_single_in_lane: true,
		...GONE,
	}
}

function read_hold(): RunHold {
	const read: HoldRead = run_hold.read_hold(TARGET)

	if (read.kind !== 'held') throw new Error(`the hold reads ${read.kind}`)

	return read.hold
}

beforeEach(() => {
	vi.spyOn(run_hold, 'session_owner').mockReturnValue(this_process())
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(LANE)
	stamp_file.replace_stamp(TARGET, first_hold())
})

afterEach(() => {
	vi.restoreAllMocks()
	run_hold.release_hold(TARGET)
})

describe('the readers of a hold a resumed child owns', () => {
	it('find the resumed child as the running session, and no other session as the owner', () => {
		run_hold_owner.transfer(TARGET, { issue: ISSUE })

		expect(run_hold_live.held_by(LANE, () => new Set([process.pid]))).toBe(ISSUE)
		expect(run_hold_session.is_session_hold(read_hold())).toBe(true)
		expect(run_hold_session.is_session_hold(read_hold(), GONE)).toBe(false)
	})

	it('stop the claim of another issue, not one of the same issue', async () => {
		run_hold_owner.transfer(TARGET, { issue: ISSUE })

		const read = run_hold.read_hold(TARGET)

		expect(await run_hold_block.blocking_message(read, OTHER_ISSUE)).toBeDefined()
		expect(await run_hold_block.blocking_message(read, ISSUE)).toBeUndefined()
	})
})

describe('the readers of a hold only its ship carries on', () => {
	it('take neither the ship nor this session for its owner', () => {
		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(run_hold_live.held_by(LANE, () => new Set([process.pid]))).toBeUndefined()
		expect(run_hold_session.is_session_hold(read_hold())).toBe(false)
	})

	it('name the ship in place of the ended owner', () => {
		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(run_hold.held_message(read_hold())).toContain(`(pid ${String(process.pid)})`)
		expect(run_hold_live.live_hold(LANE)).toStrictEqual({
			issue: ISSUE,
			pid: process.pid,
			is_ship: true,
		})
	})

	it('name the owner while it still runs', () => {
		const owner_start = process_identity.read_start(process.ppid)

		stamp_file.replace_stamp(TARGET, { ...first_hold(), owner_pid: process.ppid, owner_start })
		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(run_hold.held_message(read_hold())).toContain(`(pid ${String(process.ppid)})`)
		expect(run_hold_live.live_hold(LANE)).toStrictEqual({ issue: ISSUE, pid: process.ppid })
	})

	it('stop the claim of another issue', async () => {
		run_hold_owner.mark_ship(TARGET, ISSUE)

		const read = run_hold.read_hold(TARGET)

		expect(await run_hold_block.blocking_message(read, OTHER_ISSUE)).toBeDefined()
	})
})
