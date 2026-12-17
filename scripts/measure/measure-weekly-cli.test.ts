import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { measure_weekly_cli, type WeeklyContext } from './measure-weekly-cli'

// joshuafolkken/kit#9568: the standing weekly measurement run. The GitHub reads and writes are
// mocked; the hook ledger is a temporary directory.

const { read_issue, issue_comment, issue_edit_body, sync, role_rules } = vi.hoisted(() => ({
	role_rules: vi.fn<() => Promise<number>>(),
	read_issue: vi.fn<(issue_number: string) => Promise<unknown>>(),
	issue_comment: vi.fn<(issue_number: string, body: string) => Promise<string>>(),
	issue_edit_body: vi.fn<(issue_number: string, body: string) => Promise<string>>(),
	sync: vi.fn<
		(issues: ReadonlyArray<{ number: number; body?: string }>, now: number) => Promise<void>
	>(),
}))

vi.mock('#scripts/issue/issue-read-cli', () => ({ issue_read_cli: { read_issue } }))
vi.mock('#scripts/gh/git-gh-issue-write', () => ({
	git_gh_issue_write: { issue_comment, issue_edit_body },
}))
vi.mock('#scripts/issue/issue-not-before-label', () => ({ issue_not_before_label: { sync } }))

const ISSUE = '9600'
const NOW = new Date('2026-12-08T06:00:00Z')
const NEXT = '2026-12-15T06:00Z'
const RULE_VALUE = 'rule value'
const OPEN = 'OPEN'
const PROSPECT = '- 見込み: `file-edits` 0 (#9541)'
const BODY = '## Background\n\n- 実施可能日: 2026-12-08T06:00Z\n'
const make_directory = temporary_directory('suite')
const work = make_directory('measure-weekly-cli-')
const LEDGER = path.join(work, 'ledger')

mkdirSync(LEDGER)
writeFileSync(
	path.join(LEDGER, '2026-12-07.jsonl'),
	`${JSON.stringify({ at: '2026-12-07T00:00:00Z', hook: 'guard', rule: 'file-edits', tool: 'Bash', session: '', command: 'ls' })}\n`,
)

function issue_result(state: string, is_trusted: boolean): unknown {
	const comments = [{ author: 'a', created_at: '2026-12-01T00:00:00Z', body: PROSPECT, is_trusted }]

	return { kind: 'issue', content: { fields: { title: 't', state, body: BODY }, comments } }
}

function context(directory: string | undefined): WeeklyContext {
	return { now: NOW, directory, rule_value: async () => `${RULE_VALUE}\n`, role_rules }
}

function posted(): string {
	return issue_comment.mock.calls[0]?.[1] ?? ''
}

beforeEach(() => {
	read_issue.mockReset().mockResolvedValue(issue_result(OPEN, true))
	issue_comment.mockReset().mockResolvedValue('https://github.com/o/r/issues/9600#issuecomment-1')
	issue_edit_body.mockReset().mockResolvedValue('')
	sync.mockReset().mockResolvedValue(undefined)
	role_rules.mockReset().mockResolvedValue(0)
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('measure_weekly_cli.run — one weekly run', () => {
	it('comments the report, then moves the start time a week on and syncs its label', async () => {
		expect(await measure_weekly_cli.run([ISSUE], context(LEDGER))).toBe(0)
		expect(posted()).toContain(`${PROSPECT} → 今週 1（前週 —）`)
		expect(posted()).toContain(RULE_VALUE)
		expect(issue_edit_body).toHaveBeenCalledWith(ISSUE, expect.stringContaining(`: ${NEXT}`))
		expect(sync).toHaveBeenCalledWith(
			[{ number: Number(ISSUE), body: expect.stringContaining(NEXT) }],
			NOW.getTime(),
		)
		expect(role_rules).toHaveBeenCalledOnce()
	})

	it('fails after the comment and the re-arm when role:rules throws, naming the rerun', async () => {
		role_rules.mockRejectedValue(new Error('boom'))

		expect(await measure_weekly_cli.run([ISSUE], context(LEDGER))).toBe(1)
		expect(issue_comment).toHaveBeenCalledOnce()
		expect(issue_edit_body).toHaveBeenCalledOnce()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('rerun only'))
	})

	it('reads no prospect from an untrusted comment', async () => {
		read_issue.mockResolvedValue(issue_result(OPEN, false))

		expect(await measure_weekly_cli.run([ISSUE], context(LEDGER))).toBe(0)
		expect(posted()).not.toContain(PROSPECT)
	})
})

describe('measure_weekly_cli.run — refusals', () => {
	it.each([[[]], [['x']], [[ISSUE, ISSUE]]])('refuses the usage %j', async (argv) => {
		expect(await measure_weekly_cli.run(argv, context(LEDGER))).toBe(1)
		expect(read_issue).not.toHaveBeenCalled()
	})

	it('refuses without a ledger directory', async () => {
		expect(await measure_weekly_cli.run([ISSUE], context(undefined))).toBe(1)
		expect(read_issue).not.toHaveBeenCalled()
	})

	it.each([[issue_result('CLOSED', true)], [{ kind: 'unreadable' }]])(
		'writes nothing for a closed or unreadable issue',
		async (result) => {
			read_issue.mockResolvedValue(result)

			expect(await measure_weekly_cli.run([ISSUE], context(LEDGER))).toBe(1)
			expect(issue_comment).not.toHaveBeenCalled()
			expect(issue_edit_body).not.toHaveBeenCalled()
		},
	)
})
