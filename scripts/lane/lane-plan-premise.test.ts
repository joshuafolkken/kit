import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { auto_ok_cli } from '#scripts/auto-ok/auto-ok-cli'
import { git_ancestor } from '#scripts/git/git-ancestor'
import { git_common_directory } from '#scripts/git/git-common-directory'
import type { OpenIssueData } from '#scripts/git/git-schemas'
import { cutoff_of } from '#scripts/git/listing-cutoff'
import { trusted_measure } from '#scripts/issue/trusted-measure'
import { line_budget } from '#scripts/lines/line-budget'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lane_plan } from './lane-plan'
import { lane_plan_check } from './lane-plan-check'
import { lane_plan_cli } from './lane-plan-cli'
import { lane_plan_signals } from './lane-plan-signals'
import { lane_registry } from './lane-registry'

// joshuafolkken/kit#7022: joshuafolkken/kit#6982 was filed on a premise that no longer held, and its lane
// noticed only by chance. A first `lane:plan` re-runs the premises and stops before the first edit.

const make_directory = temporary_directory('suite')
const ROOT = make_directory('lane-plan-premise-')
const ISSUE = 6982
const FILE = 'scripts/lane/one.ts'
const COMMAND = 'pnpm josh count'
const HOLDS = `## 背景\n\n- 前提: \`${COMMAND}\` <= 5\n`
const NO_PREMISE = '## 背景\n\n- 種別: 非不具合\n'
const UNREADABLE = 'measured unreadable'
const LISTING_LIMIT = 100
const directory = path.join(ROOT, 'lane')

const MAIN_ROOT = make_directory(path.join(ROOT, 'main-'))
const MAIN_ONLY_COMMAND = 'cat main-only-record.txt'
const MAIN_ONLY = `## 背景\n\n- 前提: \`${MAIN_ONLY_COMMAND}\` <= 5\n`
const real_run_command = trusted_measure.run_command
const LANE_FAILED = { kind: 'failed', message: 'no such file' } as const

const fetch_opted_in = vi.spyOn(auto_ok_cli, 'fetch_opted_in')
const read_trusted_body = vi.spyOn(trusted_measure, 'read_trusted_body')
const run_command = vi.spyOn(trusted_measure, 'run_command')
const is_ancestor = vi.spyOn(git_ancestor, 'is_ancestor')
const error = vi.spyOn(console, 'error')
const info = vi.spyOn(console, 'info')

function listed(body: string): Awaited<ReturnType<typeof auto_ok_cli.fetch_opted_in>> {
	const labels = [{ name: 'in-progress' }, { name: 'auto-ok' }]
	const issues: Array<OpenIssueData> = [
		{ number: ISSUE, title: 'premised', createdAt: '2026-11-10T00:00:00Z', labels, body },
	]

	return { kind: 'read', issues, cutoff: cutoff_of(issues.length, LISTING_LIMIT, false) }
}

async function plan_with(body: string): Promise<number> {
	fetch_opted_in.mockResolvedValue(listed(body))
	read_trusted_body.mockResolvedValue({
		kind: 'trusted',
		body,
		issue: String(ISSUE),
		author: 'author',
		editor: 'author',
	})

	return await lane_plan_cli.run([String(ISSUE), FILE], directory)
}

function printed(): string {
	return error.mock.calls.map((call) => String(call[0])).join('\n')
}

beforeEach(() => {
	vi.spyOn(line_budget, 'budgets_for').mockResolvedValue([])
	vi.spyOn(lane_plan_signals, 'signals_of').mockResolvedValue(
		lane_plan_signals.signals_from(ISSUE, { hunk_files: [], committed_files: [] }, [], 0),
	)
	vi.spyOn(git_common_directory, 'repository').mockReturnValue(
		make_directory(path.join(ROOT, 'repository-')),
	)
	vi.spyOn(lane_registry, 'main_repository_root').mockResolvedValue(MAIN_ROOT)
	is_ancestor.mockResolvedValue(true)
	error.mockImplementation(vi.fn())
	info.mockImplementation(vi.fn())
	run_command.mockReturnValue({ kind: 'ok', output: '3' })
})

// joshuafolkken/kit#9846: filing measured a premise in the main checkout, but `lane:plan` ran it in the
// lane worktree, so one reading an untracked file only the main checkout has failed there.
describe('lane:plan premise directory', () => {
	it('measures in the lane alone when the premise runs there', async () => {
		await plan_with(HOLDS)

		expect(run_command).toHaveBeenCalledOnce()
		expect(run_command).toHaveBeenCalledWith(COMMAND, expect.anything(), undefined)
	})

	it('never re-runs a premise that timed out in the lane', async () => {
		run_command.mockReturnValue({ kind: 'failed', message: 'ETIMEDOUT', timed_out: true })

		await plan_with(HOLDS)

		expect(run_command).toHaveBeenCalledOnce()
	})

	it('holds a premise reading a file only the main checkout has', async () => {
		writeFileSync(path.join(MAIN_ROOT, 'main-only-record.txt'), '3\n')
		run_command.mockImplementation(real_run_command)

		const code = await plan_with(MAIN_ONLY)

		expect(code).toBe(0)
		expect(printed()).toContain(`premise: \`${MAIN_ONLY_COMMAND}\` <= 5 measured 3`)
	})
})

// A main checkout that lags `origin/main` could pass a premise that no longer holds (#7022), so it
// re-measures only a lane failure, and only when its HEAD contains the lane's.
describe('lane:plan premise re-measure in the main checkout', () => {
	it('re-runs a premise that failed in the lane in the main checkout', async () => {
		run_command.mockReturnValueOnce(LANE_FAILED).mockReturnValueOnce({ kind: 'ok', output: '3' })

		const code = await plan_with(HOLDS)

		expect(code).toBe(0)
		expect(run_command).toHaveBeenLastCalledWith(COMMAND, expect.anything(), MAIN_ROOT)
	})

	it('stops on a value out of the bound in the lane, never re-measured in the main checkout', async () => {
		run_command.mockReturnValueOnce({ kind: 'ok', output: '9' })

		const code = await plan_with(HOLDS)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(run_command).toHaveBeenCalledOnce()
	})

	it('keeps a lane failure when the main checkout lags the lane', async () => {
		is_ancestor.mockResolvedValue(false)
		run_command.mockReturnValueOnce(LANE_FAILED)

		const code = await plan_with(HOLDS)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(run_command).toHaveBeenCalledOnce()
		expect(is_ancestor).toHaveBeenCalledWith('HEAD', 'main-worktree/HEAD')
	})
})

describe('lane:plan premises', () => {
	it('records a premise that holds and answers `clear`', async () => {
		const code = await plan_with(HOLDS)

		expect(code).toBe(0)
		expect(info).toHaveBeenCalledWith('clear')
		expect(printed()).toContain(`premise: \`${COMMAND}\` <= 5 measured 3`)
		expect(lane_plan.read(ISSUE, directory)).toBeDefined()
	})

	it.each([
		['a value out of the bound', { kind: 'ok', output: '9' }, 'measured 9'],
		['an unreadable value', { kind: 'ok', output: 'nine' }, UNREADABLE],
	] as const)('stops before the first edit on %s, unrecorded', async (_case, run, words) => {
		run_command.mockReturnValue(run)

		const code = await plan_with(HOLDS)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(info).toHaveBeenCalledWith('premise')
		expect(printed()).toContain(`\`${COMMAND}\` <= 5 ${words}`)
		expect(lane_plan.read(ISSUE, directory)).toBeUndefined()
	})

	it('stops when the body cannot be trusted, running nothing', async () => {
		fetch_opted_in.mockResolvedValue(listed(HOLDS))
		read_trusted_body.mockResolvedValue({ kind: 'refused', reason: 'untrusted author' })

		const code = await lane_plan_cli.run([String(ISSUE), FILE], directory)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(printed()).toContain('not re-run: untrusted author')
		expect(run_command).not.toHaveBeenCalled()
	})
})

describe('lane:plan premise measurement errors', () => {
	it('reports a timed-out command as a measurement error, not an unmet premise', async () => {
		run_command.mockReturnValue({ kind: 'failed', message: 'ETIMEDOUT', timed_out: true })

		const code = await plan_with(HOLDS)

		expect(code).toBe(0)
		expect(info).toHaveBeenCalledWith('clear')
		expect(printed()).toContain('not measured, error (ETIMEDOUT)')
		expect(printed()).not.toContain('do not hold')
		expect(lane_plan.read(ISSUE, directory)).toBeDefined()
	})

	it('still stops on a command that ran and failed', async () => {
		run_command.mockReturnValue({ kind: 'failed', message: 'boom' })

		const code = await plan_with(HOLDS)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(printed()).toContain('measured failed (boom)')
		expect(lane_plan.read(ISSUE, directory)).toBeUndefined()
	})
})

describe('lane:plan premise source', () => {
	it('reads the premises from the trusted body of an issue the listing does not carry', async () => {
		read_trusted_body.mockResolvedValue({
			kind: 'trusted',
			body: HOLDS,
			issue: String(ISSUE),
			author: 'author',
			editor: 'author',
		})
		fetch_opted_in.mockResolvedValue({ kind: 'unreadable' })
		run_command.mockReturnValue({ kind: 'ok', output: '9' })

		const code = await lane_plan_cli.run([String(ISSUE), FILE], directory)

		expect(code).toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(printed()).toContain(`\`${COMMAND}\` <= 5 measured 9`)
	})

	it('answers as before when an unlisted issue’s body cannot be read', async () => {
		fetch_opted_in.mockResolvedValue({ kind: 'unreadable' })
		read_trusted_body.mockResolvedValue({ kind: 'refused', reason: 'could not read issue' })

		const code = await lane_plan_cli.run([String(ISSUE), FILE], directory)

		expect(code).not.toBe(lane_plan_check.PREMISE_EXIT_CODE)
		expect(info).toHaveBeenCalledWith('wait')
		expect(run_command).not.toHaveBeenCalled()
	})
})

describe('lane:plan without a premise to re-run', () => {
	it('answers as before for an issue with no premise line, running nothing', async () => {
		const code = await plan_with(NO_PREMISE)

		expect(code).toBe(0)
		expect(info).toHaveBeenCalledWith('clear')
		expect(read_trusted_body).not.toHaveBeenCalled()
		expect(run_command).not.toHaveBeenCalled()
	})

	it('never re-runs the premises on a re-plan after the lane started', async () => {
		lane_plan.record(
			{ issue: ISSUE, paths: [FILE], planned_at: '2026-11-10T00:00:00.000Z' },
			directory,
		)
		run_command.mockReturnValue({ kind: 'ok', output: '9' })

		const code = await plan_with(HOLDS)

		expect(code).toBe(0)
		expect(run_command).not.toHaveBeenCalled()
	})
})
