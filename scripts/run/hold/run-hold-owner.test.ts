import { existsSync } from 'node:fs'
import { git_directory } from '#scripts/discovery/git-directory'
import { process_identity } from '#scripts/josh/process-identity'
import { stamp_file } from '#scripts/josh/stamp-file'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_hold, type RunHold, type SessionOwner } from './run-hold'
import { run_hold_owner } from './run-hold-owner'

// joshuafolkken/kit#9238, over real hold files.

const ISSUE = '9238'
const OTHER_ISSUE = '9236'
const GONE: SessionOwner = { owner_pid: 2_147_483_646, owner_start: 'gone' }
const LANE = temporary_directory('suite')('run-hold-owner-')
const TARGET = run_hold.hold_path(LANE)
const WRITE_FAILURE = 'disk full'
const OLD_TRANSCRIPT = '/old.jsonl'

function live_other(): SessionOwner {
	return { owner_pid: process.ppid, owner_start: process_identity.read_start(process.ppid) }
}

function this_process(): SessionOwner {
	const { pid, process_start } = process_identity.own_fields()

	return { owner_pid: pid, owner_start: process_start }
}

function write(fields: Partial<RunHold> = {}): RunHold {
	const hold: RunHold = {
		issue: ISSUE,
		taken_at: new Date().toISOString(),
		pid: 1,
		is_fullrun: true,
		is_single_in_lane: true,
		...GONE,
		...fields,
	}

	stamp_file.replace_stamp(TARGET, hold)

	return hold
}

function kind(): string {
	return run_hold.read_hold(TARGET).kind
}

function stored(): unknown {
	const read = run_hold.read_hold(TARGET)

	return read.kind === 'held' || read.kind === 'stale' ? read.hold : undefined
}

beforeEach(() => {
	vi.spyOn(run_hold, 'session_owner').mockReturnValue(this_process())
	vi.spyOn(run_hold, 'transcript_mark').mockReturnValue({})
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(LANE)
})

afterEach(() => {
	vi.restoreAllMocks()
	run_hold.release_hold(TARGET)
})

describe('run_hold_owner.transfer', () => {
	it('moves only the owner, however often the run is resumed', () => {
		const before = write()

		write({ ...before, owner_transcript: OLD_TRANSCRIPT })

		run_hold_owner.transfer(TARGET, { issue: ISSUE })
		expect(stored()).toStrictEqual({ ...before, ...this_process() })

		vi.mocked(run_hold.session_owner).mockReturnValue(live_other())
		run_hold_owner.transfer(TARGET, { issue: ISSUE, cut_owner: this_process() })
		expect(stored()).toStrictEqual({ ...before, ...live_other() })
	})

	it('drops the ship of the replaced owner', () => {
		write({ ship_pid: GONE.owner_pid, ship_start: GONE.owner_start })

		run_hold_owner.transfer(TARGET, { issue: ISSUE })

		expect(stored()).not.toHaveProperty('ship_pid')
	})

	it('takes the hold of the live session that took the cut', () => {
		write(live_other())

		run_hold_owner.transfer(TARGET, { issue: ISSUE, cut_owner: live_other() })

		expect(stored()).toMatchObject(this_process())
	})

	it('takes the hold this session already owns, whichever owner the cut names', () => {
		write({ ...this_process(), owner_transcript: OLD_TRANSCRIPT })

		run_hold_owner.transfer(TARGET, { issue: ISSUE, cut_owner: GONE })

		expect(stored()).toMatchObject(this_process())
		expect(stored()).not.toHaveProperty('owner_transcript')
	})
})

describe('run_hold_owner.transfer — what it does not take', () => {
	it.each([
		['another issue', { issue: OTHER_ISSUE }],
		['another live owner', live_other()],
	])('refuses the hold of %s and leaves it as it was', (_name, fields) => {
		const before = write(fields)

		expect(run_hold_owner.refusal(TARGET, { issue: ISSUE })).toBeDefined()
		expect(() => {
			run_hold_owner.transfer(TARGET, { issue: ISSUE })
		}).toThrow()
		expect(stored()).toStrictEqual(before)
	})

	it('throws a failed write and leaves the hold as it was', () => {
		const before = write()

		vi.spyOn(stamp_file, 'replace_stamp').mockImplementation(() => {
			throw new Error(WRITE_FAILURE)
		})

		expect(() => {
			run_hold_owner.transfer(TARGET, { issue: ISSUE })
		}).toThrow(WRITE_FAILURE)
		expect(stored()).toStrictEqual(before)
	})
})

describe('the holds neither write touches', () => {
	it.each([
		['a dispatched lane or main-checkout hold', { is_single_in_lane: undefined }],
		['a halfrun stop', { is_halfrun_stop: true }],
		['a prrun stop', { prrun_stop_head: 'abc' }],
	])('leaves %s as written', (_name, fields) => {
		write(fields)
		const before = stored()

		run_hold_owner.transfer(TARGET, { issue: ISSUE })
		run_hold_owner.mark_ship(TARGET, ISSUE)
		run_hold_owner.hand_to_launched({ directory: LANE, issue: ISSUE, pid: process.ppid })

		expect(stored()).toStrictEqual(before)
	})

	it('does not recreate a released hold', () => {
		run_hold_owner.transfer(TARGET, { issue: ISSUE })
		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(existsSync(TARGET)).toBe(false)
	})
})

describe('run_hold_owner.is_abandoned', () => {
	it('is true once the owner, and any ship it has, have exited', () => {
		write()
		expect(run_hold_owner.is_abandoned(TARGET, ISSUE)).toBe(true)

		write({ ship_pid: GONE.owner_pid, ship_start: GONE.owner_start })
		expect(run_hold_owner.is_abandoned(TARGET, ISSUE)).toBe(true)
	})

	it.each<[string, Partial<RunHold>]>([
		['a live owner', live_other()],
		['a live ship', { ship_pid: process.pid, ship_start: this_process().owner_start }],
		['no recorded owner', { owner_pid: undefined, owner_start: undefined }],
		['the number of another issue', { issue: OTHER_ISSUE }],
		['no single-run mark', { is_single_in_lane: undefined }],
		['a halfrun stop mark', { is_halfrun_stop: true }],
		['a prrun stop mark', { prrun_stop_head: 'abc' }],
	])('is false for a hold with %s', (_name, fields) => {
		write(fields)

		expect(run_hold_owner.is_abandoned(TARGET, ISSUE)).toBe(false)
	})

	it('is false without a hold', () => {
		expect(run_hold_owner.is_abandoned(TARGET, ISSUE)).toBe(false)
	})
})

describe('run_hold_owner.mark_ship', () => {
	it('keeps the hold of an ended owner held while the ship runs, the owner unchanged', () => {
		const before = write()

		expect(kind()).toBe('stale')

		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(kind()).toBe('held')
		expect(stored()).toMatchObject({ ...before, ship_pid: process.pid })
	})

	it('names a successor ship in place of the ended one', () => {
		write({ ship_pid: GONE.owner_pid, ship_start: GONE.owner_start })
		expect(kind()).toBe('stale')

		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(kind()).toBe('held')
	})

	it('leaves the hold of another issue alone', () => {
		const before = write({ issue: OTHER_ISSUE })

		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(stored()).toStrictEqual(before)
	})

	it('writes nothing when its own start cannot be read', () => {
		const before = write()

		vi.spyOn(process_identity, 'own_fields').mockReturnValue({ pid: process.pid })

		run_hold_owner.mark_ship(TARGET, ISSUE)

		expect(stored()).toStrictEqual(before)
	})
})

describe('run_hold_owner.hand_to_launched', () => {
	const launched = { directory: LANE, issue: ISSUE, pid: process.ppid }

	it('names the launched child as the owner', () => {
		write()

		expect(run_hold_owner.hand_to_launched(launched)).toBeUndefined()
		expect(stored()).toMatchObject(live_other())
	})

	it('returns the refusal of another live owner instead of throwing', () => {
		vi.mocked(run_hold.session_owner).mockReturnValue(GONE)
		const before = write(this_process())

		expect(run_hold_owner.hand_to_launched(launched)).toContain(ISSUE)
		expect(stored()).toStrictEqual(before)
	})

	it('does nothing for a directory that is not a worktree', () => {
		const before = write()

		vi.mocked(git_directory.own_git_directory).mockReturnValue(undefined)

		expect(run_hold_owner.hand_to_launched(launched)).toBeUndefined()
		expect(stored()).toStrictEqual(before)
	})
})
