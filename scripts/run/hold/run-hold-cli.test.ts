import { rmSync } from 'node:fs'
import path from 'node:path'
import { git_command } from '#scripts/git/git-command'
import { run_preflight } from '#scripts/run/preflight/run-preflight'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { run_hold } from './run-hold'
import { run_hold_cli } from './run-hold-cli'

const make_directory = temporary_directory('suite')

vi.mock('#scripts/git/git-command', () => ({
	git_command: { git_directories: vi.fn(), status: vi.fn() },
}))

// The claim now runs the preflight check before it takes the tree (joshuafolkken/kit#1965), so the
// check is mocked here and defaulted to `clean`; the suite below drives the other verdicts.
vi.mock('#scripts/run/preflight/run-preflight', () => ({
	run_preflight: { CLEAN_VERDICT: 'clean', check: vi.fn() },
}))

// The sweep a successful claim runs reads git and GitHub; `run-hold-cli-tidy.test.ts` pins the call.
vi.mock('#scripts/run/hold/run-maintenance', () => ({ run_maintenance: { sweep: vi.fn() } }))

// A numbered release strips the issue's `in-progress` on GitHub; `run-hold-cli-release.test.ts` pins it.
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { unmark: vi.fn() } }))
vi.mock('#scripts/lane/lane-registry', () => ({ lane_registry: { find_open_lane: vi.fn() } }))

// A stop before commit asks the e2e record first; `run-hold-cli-stop.test.ts` pins the refusal.
vi.mock('#scripts/test/test-e2e-stamp', () => ({
	test_e2e_stamp: { is_current_tree: vi.fn(async () => true) },
}))

const git_directories = vi.mocked(git_command.git_directories)
const git_status = vi.mocked(git_command.status)
const preflight_check = vi.mocked(run_preflight.check)
const CLEAN_DECISION = { advice: '', reason: '', verdict: 'clean' } as const
const RECLAIM_DECISION = {
	advice: 'Stash with -u, switch back, then ask again',
	reason: 'Uncommitted changes are still in the tree',
	verdict: 'reclaim',
} as const
const CLEAN_TREE = ''
const DIRTY_TREE = ' M scripts/run/hold/run-hold.ts'

const TEST_PREFIX = 'run-hold-cli-test-'
const scratch = make_directory(TEST_PREFIX)
const WORKTREE = path.join(scratch, '.git')
const OTHER_WORKTREE = path.join(scratch, '.git', 'worktrees', 'second')
const COMMON = path.join(scratch, '.git')
const SEPARATE_COMMON = path.join(scratch, 'custom-git-dir')
const SEPARATE_WORKTREE = path.join(SEPARATE_COMMON, 'worktrees', 'lane')
const ISSUE = '1091'
const OTHER_ISSUE = '1090'
const NOT_A_NUMBER = 'not-a-number'
const HALFRUN_STOP_FLAG = '--halfrun-stop'
const SUCCESS_EXIT_CODE = 0
const FAILURE_EXIT_CODE = 1

const out: Array<string> = []
const errors: Array<string> = []

function reset_output(): void {
	out.length = 0
	errors.length = 0
}

beforeEach(() => {
	reset_output()
	vi.spyOn(console, 'info').mockImplementation((line: string) => {
		out.push(line)
	})
	vi.spyOn(console, 'error').mockImplementation((line: string) => {
		errors.push(line)
	})
	git_directories.mockResolvedValue([WORKTREE, COMMON])
	git_status.mockResolvedValue(CLEAN_TREE)
	preflight_check.mockResolvedValue(CLEAN_DECISION)
})

afterEach(() => {
	vi.restoreAllMocks()
	rmSync(run_hold.hold_path(WORKTREE), { force: true })
	rmSync(run_hold.hold_path(OTHER_WORKTREE), { force: true })
})

describe('parse_request', () => {
	it.each([
		[[], 'claim'],
		[[ISSUE], 'claim'],
		[[ISSUE, '--fullrun'], 'claim'],
		[[ISSUE, '--prrun'], 'claim'],
		[[ISSUE, HALFRUN_STOP_FLAG], 'halfrun-stop'],
		[[ISSUE, '--halfrun-round'], 'halfrun-round'],
		[[ISSUE, '--prrun-stop'], 'prrun-stop'],
		[[ISSUE, '--human-review-stop'], 'human-review-stop'],
		[['--adopt', ISSUE], 'adopt'],
		[['--release'], 'release'],
		[['--release', ISSUE], 'release'],
		[['--release', '--force'], 'force-release'],
	])('reads %j as %s', (argv, kind) => {
		expect(run_hold_cli.parse_request(argv)?.kind).toBe(kind)
	})

	it.each([
		[[NOT_A_NUMBER]],
		[['--release', NOT_A_NUMBER]],
		[[ISSUE, '12']],
		[['0']],
		[['--fullrun']],
		[['--adopt']],
		[['--adopt', NOT_A_NUMBER]],
		[['--adopt', ISSUE, OTHER_ISSUE]],
	])('refuses %j', (argv) => {
		expect(run_hold_cli.parse_request(argv)).toBeUndefined()
	})
})

describe('claiming a free work tree', () => {
	it('answers hold and exits zero', async () => {
		expect(await run_hold_cli.run([ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})

	// The issue number it was given, and — joshuafolkken/kit#2760 — the `fullrun` mark only `fullrun #N`'s
	// entry sets, which scopes the outside-lane cut; joshuafolkken/kit#7724 — `prrun #N`'s sets both.
	it.each([
		[[ISSUE, '--fullrun'], true, undefined],
		[[ISSUE, '--prrun'], true, true],
		[[ISSUE], undefined, undefined],
	])('records the issue for %j with is_fullrun %s, is_prrun %s', async (argv, is_full, is_pr) => {
		await run_hold_cli.run(argv)

		const read = run_hold.read_hold(run_hold.hold_path(WORKTREE))

		const hold = read.kind === 'held' ? read.hold : undefined

		expect([hold?.issue, hold?.is_fullrun, hold?.is_prrun]).toStrictEqual([ISSUE, is_full, is_pr])
	})

	it('records an unnumbered run when the issue does not exist yet', async () => {
		await run_hold_cli.run([])

		const read = run_hold.read_hold(run_hold.hold_path(WORKTREE))

		expect(read.kind === 'held' ? read.hold.issue : undefined).toBe(run_hold.UNNUMBERED_ISSUE)
	})
})

// joshuafolkken/kit#1965: `run:preflight` folded into the claim, so a numbered claim reads what an
// interrupted run left before it takes the tree, and takes it only on a clean one.
describe('the preflight check before a claim', () => {
	it('returns a non-clean preflight verdict without claiming', async () => {
		preflight_check.mockResolvedValue(RECLAIM_DECISION)

		expect(await run_hold_cli.run([ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(out).toEqual([RECLAIM_DECISION.verdict])
		expect(run_hold.read_hold(run_hold.hold_path(WORKTREE)).kind).toBe('free')
	})

	it('prints the reason and advice the check composed on standard error', async () => {
		preflight_check.mockResolvedValue(RECLAIM_DECISION)

		await run_hold_cli.run([ISSUE])

		expect(errors.join('\n')).toContain(RECLAIM_DECISION.reason)
		expect(errors.join('\n')).toContain(RECLAIM_DECISION.advice)
	})

	it('claims and answers hold only when the check reads clean', async () => {
		expect(await run_hold_cli.run([ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
		expect(preflight_check).toHaveBeenCalledWith(ISSUE)
	})

	it('does not run the check for an unnumbered claim', async () => {
		await run_hold_cli.run([])

		expect(preflight_check).not.toHaveBeenCalled()
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})
})

// A lane is a linked work tree whose HEAD is on `<N>-lane`, so the preflight `reclaim` arm would fire
// on every one; `lane:open`'s own answer covers an interrupted lane instead. A lane is detected by its
// git directory differing from the common one, not by a `.git` segment.
describe('a lane skips the preflight check', () => {
	beforeEach(() => {
		preflight_check.mockResolvedValue(RECLAIM_DECISION)
	})

	it('claims directly in a lane under a .git directory', async () => {
		git_directories.mockResolvedValue([OTHER_WORKTREE, COMMON])

		expect(await run_hold_cli.run([ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(preflight_check).not.toHaveBeenCalled()
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})

	// A `--separate-git-dir` clone or a bare repository (joshuafolkken/kit#1106) has a git directory
	// not named `.git`; comparing it to the common directory still detects the lane.
	it('claims directly in a lane whose git directory is not named .git', async () => {
		git_directories.mockResolvedValue([SEPARATE_WORKTREE, SEPARATE_COMMON])

		expect(await run_hold_cli.run([ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(preflight_check).not.toHaveBeenCalled()
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})
})

describe('claiming a work tree another run holds', () => {
	beforeEach(async () => {
		await run_hold_cli.run([ISSUE])
		reset_output()
	})

	it('answers busy', async () => {
		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
	})

	it('names the holder and the time on standard error', async () => {
		await run_hold_cli.run([OTHER_ISSUE])

		expect(errors.join('\n')).toContain(`#${ISSUE}`)
		expect(errors.join('\n')).toContain(run_hold.FORCE_RELEASE_COMMAND)
	})

	it('leaves the existing record in place', async () => {
		await run_hold_cli.run([OTHER_ISSUE])

		const read = run_hold.read_hold(run_hold.hold_path(WORKTREE))

		expect(read.kind === 'held' ? read.hold.issue : undefined).toBe(ISSUE)
	})

	it('does not stop a run in a different work tree of the same repository', async () => {
		git_directories.mockResolvedValue([OTHER_WORKTREE, COMMON])

		expect(await run_hold_cli.run([OTHER_ISSUE])).toBe(SUCCESS_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})
})

describe('releasing', () => {
	it('frees the tree for the next run', async () => {
		await run_hold_cli.run([ISSUE])
		await run_hold_cli.run(['--release', ISSUE])
		reset_output()

		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})

	it('answers none when nothing held it', async () => {
		await run_hold_cli.run(['--release'])

		expect(out).toEqual([run_hold_cli.NONE_VERDICT])
	})

	it('releases the unnumbered run the bare claim recorded', async () => {
		await run_hold_cli.run([])
		reset_output()

		expect(await run_hold_cli.run(['--release'])).toBe(SUCCESS_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.RELEASED_VERDICT])
	})
})

// A record can expire while the work it was guarding is still sitting in the tree — `halfrun`'s stop
// before commit is exactly that — so the age alone never decides.
const EXPIRED_AT = new Date(Date.now() - (run_hold.HOLD_MAX_AGE_HOURS + 1) * 3_600_000)

describe('an expired record', () => {
	beforeEach(() => {
		run_hold.write_hold(run_hold.hold_path(WORKTREE), ISSUE, EXPIRED_AT)
		reset_output()
	})

	it('is replaced when the tree it guarded is clean', async () => {
		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
	})

	it('still stops the claim while the tree has uncommitted work', async () => {
		git_status.mockResolvedValue(DIRTY_TREE)

		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
		expect(errors.join('\n')).toContain('uncommitted changes')
	})

	// A child of the same issue re-dispatched into its lane resumes the work its killed run left.
	it('is adopted with the work it guarded by a claim for its own issue', async () => {
		git_status.mockResolvedValue(DIRTY_TREE)

		await run_hold_cli.run([ISSUE])

		expect(out).toEqual([run_hold_cli.HOLD_VERDICT])
		expect(run_hold.read_hold(run_hold.hold_path(WORKTREE))).toMatchObject({ kind: 'held' })
	})

	// Replacing an expired record is still a race between everyone who found it expired, so the
	// replacement goes through the same exclusive create the free path does.
	it('answers busy to the replacement that lost the exclusive create', async () => {
		vi.spyOn(run_hold, 'create_hold').mockReturnValue(false)

		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
	})

	it('stops the claim when the tree state could not be read', async () => {
		git_status.mockRejectedValue(new Error('git is not on the path'))

		await run_hold_cli.run([OTHER_ISSUE])

		expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
	})
})

// A stopped run's record is left for its own adopt path, so its stop mark survives the claim.
describe('an expired stop-marked record', () => {
	it.each([
		['halfrun', { is_halfrun_stop: true }],
		['prrun', { prrun_stop_head: 'abc123' }],
	])(
		'still stops a claim for its own issue at a %s stop while the tree is dirty',
		async (_, mark) => {
			const target = run_hold.hold_path(WORKTREE)

			run_hold.create_stop_hold(target, ISSUE, mark, EXPIRED_AT)
			git_status.mockResolvedValue(DIRTY_TREE)

			await run_hold_cli.run([ISSUE])

			expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
			expect(run_hold.read_hold(target)).toMatchObject({ hold: mark })
		},
	)
})

// Two sessions typing an entry point in the same second both read a free tree. The exclusive create
// is what makes exactly one of them win, and the loser must be told so rather than told it won.
describe('two claims racing for one tree', () => {
	it('answers busy to the claim that lost the exclusive create', async () => {
		vi.spyOn(run_hold, 'create_hold').mockReturnValue(false)

		await run_hold_cli.run([ISSUE])

		expect(out).toEqual([run_hold_cli.BUSY_VERDICT])
	})
})

describe('a failure nobody planned for', () => {
	it('still prints a token rather than leaving standard output empty', async () => {
		vi.spyOn(run_hold, 'read_hold').mockImplementation(() => {
			throw new Error('EACCES')
		})

		expect(await run_hold_cli.run([ISSUE])).toBe(FAILURE_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.UNKNOWN_VERDICT])
	})
})

describe('a tree whose git directory cannot be read', () => {
	it('answers unknown and exits non-zero rather than letting the run through', async () => {
		git_directories.mockRejectedValue(new Error('not a git repository'))

		expect(await run_hold_cli.run([ISSUE])).toBe(FAILURE_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.UNKNOWN_VERDICT])
		expect(errors).toEqual([run_hold.unknown_message()])
	})
})

// joshuafolkken/kit#3589: the catch around the whole answer reported every failure as an unreadable
// git directory and dropped the failure itself.
describe('a failure past the git directory', () => {
	it('answers unknown with the failure rather than the git directory message', async () => {
		preflight_check.mockRejectedValue(new TypeError('decision is not iterable'))

		expect(await run_hold_cli.run([ISSUE])).toBe(FAILURE_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.UNKNOWN_VERDICT])
		expect(errors).toEqual(['run:hold failed and established nothing: decision is not iterable'])
	})

	it('names the unreadable record when a stop cannot parse it', async () => {
		vi.spyOn(run_hold, 'read_hold').mockReturnValue({ kind: 'unreadable' })

		expect(await run_hold_cli.run([ISSUE, HALFRUN_STOP_FLAG])).toBe(FAILURE_EXIT_CODE)
		expect(out).toEqual([run_hold_cli.UNKNOWN_VERDICT])
		expect(errors).toEqual([run_hold.unreadable_message()])
	})
})

describe('a call it cannot parse', () => {
	it('prints the usage and exits non-zero', async () => {
		expect(await run_hold_cli.run(['nonsense'])).toBe(FAILURE_EXIT_CODE)
		expect(errors).toEqual([run_hold_cli.USAGE])
	})
})
