import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { own_transcript } from '#scripts/cost-runtime/own-transcript'
import { temporary_directory } from '#tools/test/temporary-directory'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue_plan_cli } from './issue-plan-cli'
import { plan_consumers_section } from './plan-consumers-section'

// joshuafolkken/kit#9546: a plan weighing approaches goes through the `design-consultant` unit first.

const { issue_view_json, issue_edit_body, issue_add_label } = vi.hoisted(() => ({
	issue_view_json: vi.fn(async () => JSON.stringify({ body: '', author_association: 'OWNER' })),
	issue_edit_body: vi.fn(
		async (_issue: string, _text: string, _repo?: string) => 'https://github.com/o/r/issues/7',
	),
	issue_add_label: vi.fn(async () => true),
}))

vi.mock('#scripts/cost-runtime/own-transcript', () => ({
	own_transcript: { read: vi.fn(() => undefined) },
}))
vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: { issue_view_json, issue_edit_body, issue_add_label, issue_comment: vi.fn() },
}))
vi.mock('#scripts/issue/issue-plan-target', () => ({
	issue_plan_target: {
		foreign_of: vi.fn(() => undefined),
		mark_unverified: vi.fn(async () => true),
		clear_unverified: vi.fn(async () => true),
	},
}))
vi.mock('#scripts/issue/issue-plan-notify', () => ({
	issue_plan_notify: { send: vi.fn(), next_of: vi.fn(async () => 'Next: none') },
}))
vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of: vi.fn(() => false), marked_issue: vi.fn(() => '7') },
}))
vi.mock('#scripts/issue/plan-size-check', () => ({
	plan_size_check: {
		problem_of: vi.fn(async () => await undefined),
		settle: vi.fn(async () => true),
		next_steps: (): string => 'split steps',
	},
}))

const UNIT = 'design-consultant'
const CONSUMERS = `${plan_consumers_section.HEADING}\n- なし（no concept）\n`
const CONCLUSION = '相談: B — design-consultant: smaller surface'
const CHOICE = '### 方式の選択\n- A: hook\n- B: gate in the command'
const PLAN = `## 計画\n- step in \`scripts/issue/issue-plan-cli.ts\`\n\n${CONSUMERS}`
const work = temporary_directory('suite')('issue-plan-consultation-')
const PLAIN_FILE = path.join(work, 'plain.md')
const UNASKED_FILE = path.join(work, 'unasked.md')
const CONSULTED_FILE = path.join(work, 'consulted.md')

writeFileSync(PLAIN_FILE, PLAN)
writeFileSync(UNASKED_FILE, `${PLAN}\n${CHOICE}\n`)

function plan_argv(file_path: string): Array<string> {
	return ['7', '--body-file', file_path]
}

writeFileSync(CONSULTED_FILE, `${PLAN}\n${CHOICE}\n${CONCLUSION}\n`)

function transcript_with(subagent_type: string): string {
	const block = { type: 'tool_use', id: 'toolu_1', name: 'Agent', input: { subagent_type } }

	return JSON.stringify({ type: 'assistant', message: { content: [block] } })
}

beforeEach(() => {
	issue_edit_body.mockClear()
	vi.mocked(own_transcript.read).mockReturnValue(transcript_with('investigator'))
	vi.spyOn(console, 'info').mockImplementation(() => undefined)
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('issue:plan design consultation', () => {
	it('refuses a plan weighing approaches without a consultation, before any write', async () => {
		await expect(issue_plan_cli.run(plan_argv(UNASKED_FILE))).resolves.toBe(1)
		expect(issue_edit_body).not.toHaveBeenCalled()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining(UNIT))
	})

	it('records a consulted plan with its conclusion and the count marker', async () => {
		vi.mocked(own_transcript.read).mockReturnValue(transcript_with(UNIT))

		await expect(issue_plan_cli.run(plan_argv(CONSULTED_FILE))).resolves.toBe(0)
		const written = String(issue_edit_body.mock.calls[0]?.[1])

		expect(written).toContain(CONCLUSION)
		expect(written).toContain('<!-- josh:design-consultation plan calls=1 -->')
	})

	it('records a plan with no approach section unchanged', async () => {
		await expect(issue_plan_cli.run(plan_argv(PLAIN_FILE))).resolves.toBe(0)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAN, undefined)
	})
})
