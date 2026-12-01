import { git_directory } from '#scripts/discovery/git-directory'
import { run_hold, type HoldRead, type RunHold } from '#scripts/run/hold/run-hold'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lane_single_hold } from './lane-single-hold'

const DIRECTORY = '/lanes/9242'
// Git suffixed the worktree's name, so the issue alone would miss its hold.
const OWN = '/repo/.git/worktrees/92421'
const HOLD: RunHold = {
	issue: '9242',
	taken_at: '2026-11-30T09:00:00.000Z',
	pid: 1,
	is_fullrun: true,
}
const CHILD_HOLD = 'a dispatched child’s hold'
const SINGLE: RunHold = { ...HOLD, is_single_in_lane: true }

function arrange(read: HoldRead, own: string | undefined = OWN): void {
	vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(own)
	vi.spyOn(run_hold, 'read_hold').mockImplementation((path) =>
		path === run_hold.hold_path(OWN) ? read : { kind: 'free' },
	)
}

afterEach(() => vi.restoreAllMocks())

describe('lane_single_hold', () => {
	it('reads a single run’s hold from the lane’s own git directory (ac-e3ac258b)', () => {
		arrange({ kind: 'held', hold: SINGLE })

		expect(lane_single_hold.read(DIRECTORY)).toStrictEqual({ kind: 'held', hold: SINGLE })
		expect(lane_single_hold.is_held(DIRECTORY)).toBe(true)
		expect(git_directory.own_git_directory).toHaveBeenCalledWith(DIRECTORY)
	})

	it.each<[string, HoldRead]>([
		[CHILD_HOLD, { kind: 'held', hold: HOLD }],
		['a stale single run’s hold', { kind: 'stale', hold: SINGLE }],
		['no hold', { kind: 'free' }],
	])('reads %s as free (ac-e3ac258b)', (_name, read) => {
		arrange(read)

		expect(lane_single_hold.read(DIRECTORY)).toStrictEqual({ kind: 'free' })
		expect(lane_single_hold.is_held(DIRECTORY)).toBe(false)
	})

	// joshuafolkken/kit#9263: `read` answers free for all but the first two.
	it.each<[string, HoldRead, boolean]>([
		['no hold', { kind: 'free' }, true],
		['a single run’s hold', { kind: 'held', hold: SINGLE }, false],
		[CHILD_HOLD, { kind: 'held', hold: HOLD }, false],
		['a stale hold', { kind: 'stale', hold: SINGLE }, false],
		['an unreadable hold', { kind: 'unreadable' }, false],
	])('reads whether a lane with %s is unclaimed', (_name, read, is_unclaimed) => {
		arrange(read)

		expect(lane_single_hold.is_unclaimed(DIRECTORY)).toBe(is_unclaimed)
	})

	it('reads a lane with no git directory as not unclaimed', () => {
		vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(undefined)

		expect(lane_single_hold.is_unclaimed(DIRECTORY)).toBe(false)
	})

	it('reads a lane with no git directory as free (ac-e3ac258b)', () => {
		vi.spyOn(git_directory, 'own_git_directory').mockReturnValue(undefined)

		expect(lane_single_hold.is_held(DIRECTORY)).toBe(false)
	})
})
