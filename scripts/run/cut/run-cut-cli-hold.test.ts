import { stamp_file } from '#scripts/josh/stamp-file'
import { beforeEach, describe, expect, it } from 'vitest'
import { run_cut } from './run-cut'
import { run_cut_cli } from './run-cut-cli'
import { run_cut_cli_fixture } from './run-cut-cli-fixture'
import { run_cut_decline } from './run-cut-decline'
import { run_cut_report } from './run-cut-report'

const {
	BRANCH,
	CONTEXT_UNDER,
	ISSUE,
	REPOSITORY,
	WITH_HANDOFF,
	launch,
	printed_errors,
	session_verdict,
	state,
	target,
	verdict,
} = run_cut_cli_fixture

run_cut_cli_fixture.install()

// The decline record is keyed to the fixture's scratch repository, so each case starts without one.
beforeEach(() => {
	stamp_file.remove_stamp(run_cut_decline.decline_path(REPOSITORY))
})

const FAILURE_EXIT_CODE = 1
const HOLD_COMMAND = `pnpm josh run:hold ${ISSUE} --fullrun`
const HOLD = { hold_taken_at: '2026-10-16T00:00:00.000Z' }

function hold_released(): void {
	state.mockResolvedValue({ branch: BRANCH, is_dirty: true, is_held: false })
}

// joshuafolkken/kit#9622: an adopt-branch merge conflict stop releases the run's hold. The child merged
// by hand and cut in its lane, and the cut was written without the hold — a cut every resume refuses
// `stale`, leaving only `run:cut --end` and a fresh start.
describe('a lane cut after the hold was released', () => {
	it('writes no --impl cut, relaunches nothing and names the command that retakes the hold', async () => {
		hold_released()

		const code = await run_cut_cli.run(['--impl', ISSUE, ...WITH_HANDOFF])

		expect([code, verdict()]).toStrictEqual([FAILURE_EXIT_CODE, run_cut_cli.UNREADY_VERDICT])
		expect(run_cut.read_cut(target()).kind).toBe('none')
		expect(launch).not.toHaveBeenCalled()
		expect(printed_errors()).toContain(HOLD_COMMAND)
	})

	it('records the refused --impl cut as a decline under the hold it answered', async () => {
		state.mockResolvedValue({ branch: BRANCH, is_dirty: true, is_held: false, ...HOLD })

		await run_cut_cli.run(['--impl', ISSUE, ...WITH_HANDOFF])

		expect(verdict()).toBe(run_cut_cli.UNREADY_VERDICT)
		expect(run_cut_decline.read(REPOSITORY)).toStrictEqual({ issue: ISSUE, ...HOLD })
	})

	it('writes no pre-gate cut either', async () => {
		hold_released()

		await run_cut_cli.run([ISSUE])

		expect(verdict()).toBe(run_cut_cli.UNREADY_VERDICT)
		expect(run_cut.read_cut(target()).kind).toBe('none')
	})

	it('cuts once the hold is retaken, and the cut resumes into implementation', async () => {
		hold_released()
		await run_cut_cli.run(['--impl', ISSUE, ...WITH_HANDOFF])
		state.mockResolvedValue({ branch: BRANCH, is_dirty: true, is_held: true })

		await run_cut_cli.run(['--impl', ISSUE, ...WITH_HANDOFF])
		session_verdict.mockReturnValue(CONTEXT_UNDER)
		await run_cut_cli.run(['--resume', ISSUE])

		expect(verdict()).toBe(run_cut_cli.RESUME_IMPL_VERDICT)
	})
})

describe('a resume in a tree without the hold', () => {
	it('is refused stale with the reason and the steps that continue the run', async () => {
		await run_cut_cli.run(['--impl', ISSUE, ...WITH_HANDOFF])
		session_verdict.mockReturnValue(CONTEXT_UNDER)
		hold_released()

		const code = await run_cut_cli.run(['--resume', ISSUE])

		expect([code, verdict()]).toStrictEqual([FAILURE_EXIT_CODE, run_cut_report.STALE_VERDICT])
		expect(printed_errors()).toContain(HOLD_COMMAND)
		expect(printed_errors()).toContain(`pnpm josh run:cut --end ${ISSUE}`)
	})
})
