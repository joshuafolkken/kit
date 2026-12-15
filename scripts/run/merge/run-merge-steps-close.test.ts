import { josh_command } from '#scripts/josh/josh-run'
import { lane_close } from '#scripts/lane/lane-close'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_hold } from '#scripts/run/hold/run-hold'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it, vi } from 'vitest'

const make_directory = temporary_directory('suite')

// joshuafolkken/kit#4300: a close a process outlived exits non-zero. The merge is already done, so the
// run logs the incomplete close and carries on — the supervisor closes the lane again.

vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { issue_add_label: vi.fn(), issue_try_comment: vi.fn() },
}))
vi.mock('#scripts/run/label/run-label', () => ({ run_label: { unmark: vi.fn() } }))
vi.mock('#scripts/lane/lane-reap', () => ({ lane_reap: { reap_child: vi.fn() } }))
vi.mock('./run-merge-cleanup', () => ({ run_merge_cleanup: { clean: vi.fn() } }))
vi.mock('#scripts/epic/epic-close', () => ({ epic_close: { close_completed_epics: vi.fn() } }))

const { run_merge_steps } = await import('./run-merge-steps')

const CONTEXT = {
	child: '4300',
	epic: undefined,
	repo: undefined,
	over: true as const,
	owner: run_carry.NO_OWNER,
}
// No `.git` in it, so the merged path closes it without a stash.
const LANE_DIRECTORY = make_directory('lane-close-')
const LANE_CLOSE_COMMAND = 'lane:close'
const REASON = 'Closing the lane for #4300 left this behind: process 912 (owned by root).'

async function run_with(
	command: string | undefined,
): Promise<{ code: number; out: string; err: string }> {
	await Promise.resolve()

	return command === LANE_CLOSE_COMMAND
		? { code: 1, out: '', err: REASON }
		: { code: 0, out: '', err: '' }
}

describe('run_merge_steps.do_merged — an incomplete lane close', () => {
	it('logs the incomplete close and finishes the merged step', async () => {
		const error = vi.spyOn(console, 'error').mockReturnValue()

		vi.spyOn(lane_close, 'resolve_lane').mockResolvedValue({
			existing: undefined,
			targets: { directory: LANE_DIRECTORY, branch: `${CONTEXT.child}-lane` },
		})
		vi.spyOn(run_hold, 'worktree_directory').mockResolvedValue(undefined)
		vi.spyOn(josh_command, 'josh_run').mockImplementation(
			async ([command]) => await run_with(command),
		)

		await expect(run_merge_steps.do_merged(CONTEXT, vi.fn())).resolves.toBeUndefined()
		expect(error).toHaveBeenCalledWith(REASON)
		expect(error).toHaveBeenCalledWith(expect.stringContaining('lane:close is incomplete'))
	})
})

// joshuafolkken/kit#9336: a `run:handoff` lane is no run's child, so a concurrent `backlogrun`'s carry
// record, owned by another session, does not refuse its merge.
describe('run_merge_steps.do_merged — an uncounted child', () => {
	it('records and closes the lane while a foreign carry record would refuse it', async () => {
		vi.spyOn(console, 'error').mockReturnValue()
		vi.spyOn(run_carry, 'repository_directory').mockResolvedValue('/stub')
		vi.spyOn(run_carry, 'read_carry').mockReturnValue({
			kind: 'carried',
			carry: {
				invocation: 'backlogrun',
				started_at: new Date().toISOString(),
				merged: 0,
				filed: 0,
				cuts: 0,
				failures: 0,
				outages: 0,
				is_handed_off: true,
			},
		})
		vi.spyOn(run_hold, 'worktree_directory').mockResolvedValue(undefined)
		const run = vi.spyOn(josh_command, 'josh_run').mockResolvedValue({ code: 0, out: '', err: '' })
		const record = vi.fn()

		await run_merge_steps.do_merged({ ...CONTEXT, is_uncounted: true }, record)

		expect(record).toHaveBeenCalledWith(CONTEXT.child, expect.any(Date))
		expect(run).toHaveBeenCalledWith([LANE_CLOSE_COMMAND, CONTEXT.child])
	})
})
