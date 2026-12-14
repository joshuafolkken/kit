import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#scripts/gh/git-gh-repo', () => ({
	git_gh_repo: { repo_get_name_with_owner: vi.fn() },
}))
vi.mock('#scripts/notify/telegram-test', () => ({
	telegram_test: { send_values: vi.fn() },
}))
vi.mock('./issue-priority-raise', () => ({
	issue_priority_raise: { read_issue: vi.fn() },
}))

const { git_gh_repo } = await import('#scripts/gh/git-gh-repo')
const { telegram_test } = await import('#scripts/notify/telegram-test')
const { issue_priority_raise } = await import('./issue-priority-raise')
const { issue_plan_notify } = await import('./issue-plan-notify')

const NEXT_LINE = 'Next: halfrun #42 | prrun #42 | fullrun #42'
const PICKED_UP = 'Next: none — backlogrun picks it up (auto-ok)'
const NOT_NEEDED_BODY = '## 背景\n\n- 人の判断: 不要\n'
const NEEDED_BODY = '## 背景\n\n- 人の判断: 要（デザインの確認）\n'
const PLAN = [
	'### 変更',
	'- first',
	'  - a detail of the first',
	'- second',
	'```',
	'- fenced',
	'```',
	'- third',
	'- fourth',
	'### 確認',
	'- not a change',
].join('\n')

function notice(overrides: { repo?: string; title?: string } = {}): {
	issue_number: string
	plan: string
	title: string | undefined
	repo: string | undefined
} {
	return { issue_number: '42', plan: PLAN, title: overrides.title, repo: overrides.repo }
}

beforeEach(() => {
	vi.spyOn(console, 'info').mockImplementation(vi.fn())
	vi.spyOn(console, 'error').mockImplementation(vi.fn())
	vi.mocked(git_gh_repo.repo_get_name_with_owner).mockResolvedValue('joshuafolkken/kit')
	vi.mocked(telegram_test.send_values).mockResolvedValue(undefined)
})

describe('issue_plan_notify.summary_of — the plan summary the notification carries', () => {
	it('takes the first three top-level items of the change section', () => {
		expect(issue_plan_notify.summary_of(PLAN)).toEqual(['first', 'second', 'third'])
	})

	it('reads a `##` change heading as well', () => {
		expect(issue_plan_notify.summary_of('## 変更\n- only')).toEqual(['only'])
	})

	it('falls back to the first top-level items of a plan without a change section', () => {
		const plan = '## 方針\n- one\n  - detail\n## 手順\n1. two\n- three\n- four'

		expect(issue_plan_notify.summary_of(plan)).toEqual(['one', 'two', 'three'])
	})

	// joshuafolkken/kit#7210: the readers translate a body key into the session language; the summary
	// shows the plan as written.
	it('keeps an item that looks like a body key as written, in either language', () => {
		const items = ['種別: 非不具合', 'Type: non-defect']
		const listed = items.map((item) => `- ${item}`).join('\n')

		expect(issue_plan_notify.summary_of(`### 変更\n${listed}`)).toEqual(items)
		expect(issue_plan_notify.summary_of(listed)).toEqual(items)
	})

	it('is empty for a plan with no list items', () => {
		expect(issue_plan_notify.summary_of('## 方針\nprose only')).toEqual([])
	})
})

function read_as(labels: ReadonlyArray<string>, body = NOT_NEEDED_BODY): void {
	vi.mocked(issue_priority_raise.read_issue).mockResolvedValue({ labels, body })
}

describe('issue_plan_notify.next_of — the Next line after a plan', () => {
	it('asks for nothing when backlogrun picks the auto-ok issue up', async () => {
		read_as(['auto-ok', 'run:planned'])

		expect(await issue_plan_notify.next_of('42')).toBe(PICKED_UP)
	})

	it.each(['run:manual', 'handoff:implementing'])(
		'names the commands and the %s exclusion beside auto-ok',
		async (label) => {
			read_as(['auto-ok', label])

			const next = await issue_plan_notify.next_of('42')

			expect(next.startsWith(`${NEXT_LINE} — auto-ok: not applied — a \`${label}\` Issue`)).toBe(
				true,
			)
		},
	)

	it('names the declared judgement as the reason an issue without auto-ok is not picked up', async () => {
		read_as([], NEEDED_BODY)

		expect(await issue_plan_notify.next_of('42')).toBe(
			`${NEXT_LINE} — auto-ok: not applied — the body declares \`- 人の判断: 要\``,
		)
	})

	it('names the missing label when the body would allow auto-ok', async () => {
		read_as([])

		expect(await issue_plan_notify.next_of('42')).toBe(
			`${NEXT_LINE} — auto-ok: not applied — the Issue carries no \`auto-ok\` label`,
		)
	})

	it('names the commands when the labels cannot be read', async () => {
		vi.mocked(issue_priority_raise.read_issue).mockResolvedValue(undefined)

		expect(await issue_plan_notify.next_of('42')).toBe(
			`${NEXT_LINE} — auto-ok: not applied — its labels could not be read`,
		)
	})
})

describe('issue_plan_notify.send — the planning notification', () => {
	it('sends the summary and the kickoff Next line as a planning message on the issue', async () => {
		await issue_plan_notify.send(notice(), NEXT_LINE)

		expect(telegram_test.send_values).toHaveBeenCalledWith({
			'task-type': 'planning',
			body: `- first\n- second\n- third\n${NEXT_LINE}`,
			'issue-url': 'https://github.com/joshuafolkken/kit/issues/42',
		})
	})

	it('sends the Next line it is given, not the kickoff line, under the summary', async () => {
		await issue_plan_notify.send(notice(), PICKED_UP)

		expect(telegram_test.send_values).toHaveBeenCalledWith(
			expect.objectContaining({ body: `- first\n- second\n- third\n${PICKED_UP}` }),
		)
	})

	it('addresses the --repo repository and passes a known title through', async () => {
		await issue_plan_notify.send(
			notice({ repo: 'joshuafolkken/other', title: 'A title' }),
			NEXT_LINE,
		)

		expect(telegram_test.send_values).toHaveBeenCalledWith(
			expect.objectContaining({
				'issue-url': 'https://github.com/joshuafolkken/other/issues/42',
				'issue-title': 'A title',
			}),
		)
		expect(git_gh_repo.repo_get_name_with_owner).not.toHaveBeenCalled()
	})

	it('warns rather than throwing when the send fails', async () => {
		vi.mocked(telegram_test.send_values).mockRejectedValue(new Error('offline'))

		await expect(issue_plan_notify.send(notice(), NEXT_LINE)).resolves.toBeUndefined()
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('offline'))
	})
})

describe('issue_plan_notify.send_planning — the send every planning message shares', () => {
	const MESSAGE = {
		issue_number: '7',
		body: 'a written body',
		title: undefined,
		repo: undefined,
		command: 'epic',
	}

	it('sends the written body as a planning message on the checkout issue', async () => {
		await issue_plan_notify.send_planning(MESSAGE)

		expect(telegram_test.send_values).toHaveBeenCalledWith({
			'task-type': 'planning',
			body: MESSAGE.body,
			'issue-url': 'https://github.com/joshuafolkken/kit/issues/7',
		})
	})

	it('names the calling command when the send fails', async () => {
		vi.mocked(telegram_test.send_values).mockRejectedValue(new Error('offline'))

		await issue_plan_notify.send_planning(MESSAGE)

		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('epic could not send'))
	})
})
