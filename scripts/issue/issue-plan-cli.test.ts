import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { temporary_directory } from '#tools/test/temporary-directory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLANNED_LABEL } from './issue-labels'
import { issue_plan_cli } from './issue-plan-cli'
import { plan_consumers_section } from './plan-consumers-section'

// joshuafolkken/kit#4134: the title, the plan and `run:planned` in one call. The `gh` surface is mocked
// so each write the command would make is read back without touching GitHub.

// Each write takes the issue, its text and the optional `--repo` it was addressed to.
type IssueWrite<T> = (issue_number: string, text: string, repo?: string) => Promise<T>

const { issue_view_json, issue_edit_body, issue_edit_title, issue_comment, issue_add_label } =
	vi.hoisted(() => ({
		issue_view_json:
			vi.fn<(issue_number: string, fields: string, repo?: string) => Promise<string | undefined>>(),
		issue_edit_body: vi.fn<IssueWrite<string>>(),
		issue_edit_title: vi.fn<IssueWrite<string>>(),
		issue_comment: vi.fn<IssueWrite<string>>(),
		issue_add_label: vi.fn<IssueWrite<boolean>>(),
	}))

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_view_json,
		issue_edit_body,
		issue_edit_title,
		issue_comment,
		issue_add_label,
	},
}))

// joshuafolkken/kit#7733: the target check, covered by `issue-plan-target.test.ts`.
const { foreign_of, mark_unverified, clear_unverified } = vi.hoisted(() => ({
	foreign_of: vi.fn<(repo?: string) => string | undefined>(),
	mark_unverified: vi.fn<() => Promise<boolean>>(async () => true),
	clear_unverified: vi.fn<() => Promise<boolean>>(async () => true),
}))

vi.mock('#scripts/issue/issue-plan-target', () => ({
	issue_plan_target: { foreign_of, mark_unverified, clear_unverified },
}))

const NEXT = 'Next: none — backlogrun picks it up (auto-ok)'
const { send_notice, next_of } = vi.hoisted(() => ({
	send_notice: vi.fn<() => Promise<void>>(),
	next_of: vi.fn<() => Promise<string>>(),
}))

vi.mock('#scripts/issue/issue-plan-notify', () => ({
	issue_plan_notify: { send: send_notice, next_of },
}))

const { is_child_of, marked_issue, run_from_plan } = vi.hoisted(() => ({
	is_child_of: vi.fn<() => boolean>(),
	marked_issue: vi.fn<() => string | undefined>(() => '7'),
	run_from_plan: vi.fn<(issue_number: string, plan: string) => Promise<number>>(),
}))

vi.mock('#scripts/lane/lane-child-marker', () => ({
	lane_child_marker: { is_child_of, marked_issue },
}))
// `spans_of` stays real: the refusal of a plan with no backtick code span reads the plan's own text.
vi.mock(import('#scripts/lane/lane-plan-auto'), async (importOriginal) => {
	const { lane_plan_auto } = await importOriginal()

	return { lane_plan_auto: { ...lane_plan_auto, run_from_plan } }
})

const { problem_of, settle } = vi.hoisted(() => ({
	problem_of: vi.fn<() => Promise<string | undefined>>(async () => await undefined),
	settle: vi.fn<(issue_number: string, plan: string, repo?: string) => Promise<boolean>>(
		async () => true,
	),
}))

vi.mock('#scripts/issue/plan-size-check', () => ({
	plan_size_check: { problem_of, settle, next_steps: (): string => 'split steps' },
}))

const ISSUE_URL = 'https://github.com/o/r/issues/7'
const COMMENT_URL = 'https://github.com/o/r/issues/7#issuecomment-1'
const CONSUMERS_SECTION = `${plan_consumers_section.HEADING}\n- なし（the plan adds no concept）\n`
const PLAN = `## Plan\n- step one in \`scripts/issue/issue-plan-cli.ts\`\n\n${CONSUMERS_SECTION}`
const PLAN_WITHOUT_CONSUMERS = '## Plan\n- step one\n'
// Paths in plain text, as the kickoff plans of joshuafolkken/kit#9917 wrote them: none is read.
const PLAIN_PATH_PLAN = `## Plan\n- step one in scripts/issue/issue-plan-cli.ts\n\n${CONSUMERS_SECTION}`
// A backticked file `lane:plan` reads no path from: no extension at the root.
const EXTENSIONLESS_PLAN = `## Plan\n- ignore the cache in \`.gitignore\`\n\n${CONSUMERS_SECTION}`
const TITLE = 'Add issue:plan'
const OTHER_REPO = 'joshuafolkken/kit'
const BODY_FILE_FLAG = '--body-file'
const TITLE_FLAG = '--title'
const PLANNED_FLAG = '--planned'
const NO_NOTIFY_FLAG = '--no-notify'
const FILLED_BODY = '## Background'
// `lane:plan`'s exit code for `split` (`lane-plan-check.ts`).
const SPLIT_EXIT_CODE = 3

// The issue read `issue_body_or_comment` makes: the body, filed by the owner.
function body_json(body: string): string {
	return JSON.stringify({ body, author_association: 'OWNER' })
}

const make_directory = temporary_directory('suite')
const work = make_directory('issue-plan-cli-')
const PLAN_FILE = path.join(work, 'plan.md')
const EMPTY_FILE = path.join(work, 'empty.md')
const NO_CONSUMERS_FILE = path.join(work, 'no-consumers.md')
const PLAIN_PATH_FILE = path.join(work, 'plain-path.md')
const EXTENSIONLESS_FILE = path.join(work, 'extensionless.md')

writeFileSync(PLAN_FILE, PLAN)
writeFileSync(EMPTY_FILE, '  \n')
writeFileSync(NO_CONSUMERS_FILE, PLAN_WITHOUT_CONSUMERS)
writeFileSync(PLAIN_PATH_FILE, PLAIN_PATH_PLAN)
writeFileSync(EXTENSIONLESS_FILE, EXTENSIONLESS_PLAN)

// Every write succeeds on a blank body, and the session is no lane child, so no `lane:plan` runs unless
// a test says so.
function default_session(): void {
	issue_view_json.mockResolvedValue(body_json(''))
	issue_edit_body.mockResolvedValue(ISSUE_URL)
	issue_edit_title.mockResolvedValue(ISSUE_URL)
	issue_comment.mockResolvedValue(COMMENT_URL)
	issue_add_label.mockResolvedValue(true)
	foreign_of.mockReturnValue(undefined)
	is_child_of.mockReturnValue(false)
	run_from_plan.mockResolvedValue(0)
}

const printed: Array<string> = []
const errors: Array<string> = []

beforeEach(() => {
	printed.length = 0
	errors.length = 0

	default_session()
	next_of.mockResolvedValue(NEXT)
	vi.spyOn(console, 'info').mockImplementation((line: unknown) => {
		printed.push(String(line))
	})
	vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
		errors.push(String(line))
	})
})

afterEach(() => {
	vi.restoreAllMocks()
})

describe('issue_plan_cli.run — the plan goes to a blank body, else a comment', () => {
	it('writes the plan into a blank body', async () => {
		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])

		expect(code).toBe(0)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAN, undefined)
		expect(issue_comment).not.toHaveBeenCalled()
		expect(printed).toContain(`body: ${ISSUE_URL}`)
	})

	it('posts the plan as a comment when the body has content', async () => {
		issue_view_json.mockResolvedValue(body_json(FILLED_BODY))

		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])

		expect(code).toBe(0)
		expect(issue_comment).toHaveBeenCalledWith('7', PLAN, undefined)
		expect(issue_edit_body).not.toHaveBeenCalled()
		expect(printed).toContain(`comment: ${COMMENT_URL}`)
	})
})

describe('issue_plan_cli.run — a lane child’s plan runs lane:plan on its paths', () => {
	it('runs lane:plan on the recorded plan in a lane child and returns its code', async () => {
		is_child_of.mockReturnValue(true)
		run_from_plan.mockResolvedValue(SPLIT_EXIT_CODE)

		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])

		expect(code).toBe(SPLIT_EXIT_CODE)
		expect(run_from_plan).toHaveBeenCalledWith('7', PLAN)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAN, undefined)
	})

	it.each([
		{ name: 'outside a lane child', is_child: false, issue: '7', argv: [] },
		{ name: 'for another repository', is_child: true, issue: '7', argv: ['--repo', OTHER_REPO] },
		{ name: 'for another issue than the lane’s', is_child: true, issue: '8', argv: [] },
	])('runs no lane:plan $name', async ({ is_child, issue, argv }) => {
		is_child_of.mockReturnValue(is_child)

		expect(await issue_plan_cli.run([issue, BODY_FILE_FLAG, PLAN_FILE, ...argv])).toBe(0)
		expect(run_from_plan).not.toHaveBeenCalled()
	})

	it('runs no lane:plan when the plan failed to post', async () => {
		is_child_of.mockReturnValue(true)
		issue_add_label.mockResolvedValue(false)

		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG])).toBe(1)
		expect(run_from_plan).not.toHaveBeenCalled()
	})
})

describe('issue_plan_cli.run — --title and --planned act only when given', () => {
	it('touches neither the title nor the labels without the flags', async () => {
		await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])

		expect(issue_edit_title).not.toHaveBeenCalled()
		expect(issue_add_label).not.toHaveBeenCalled()
	})

	it('renames the issue on --title and labels it on --planned', async () => {
		const code = await issue_plan_cli.run([
			'7',
			BODY_FILE_FLAG,
			PLAN_FILE,
			TITLE_FLAG,
			` ${TITLE} `,
			PLANNED_FLAG,
		])

		expect(code).toBe(0)
		expect(issue_edit_title).toHaveBeenCalledWith('7', TITLE, undefined)
		expect(issue_add_label).toHaveBeenCalledWith('7', PLANNED_LABEL, undefined)
	})

	it('posts a plan over the guide without run:planned, prints the split steps and fails', async () => {
		problem_of.mockResolvedValueOnce('over the guide')

		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG])

		expect(code).toBe(1)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAN, undefined)
		expect(issue_add_label).not.toHaveBeenCalled()
		expect(errors.join('\n')).toContain('over the guide\nsplit steps')
	})

	it('fails when run:planned could not be applied', async () => {
		issue_add_label.mockResolvedValue(false)

		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG])

		expect(code).toBe(1)
		expect(errors.join('\n')).toContain(PLANNED_LABEL)
	})
})

// joshuafolkken/kit#7726: a plan naming more files than its estimate writes nothing.
describe('issue_plan_cli.run — the plan’s named files are settled before any write', () => {
	it('writes nothing and fails when the plan’s named files are refused', async () => {
		settle.mockResolvedValueOnce(false)

		const code = await issue_plan_cli.run([
			'7',
			BODY_FILE_FLAG,
			PLAN_FILE,
			TITLE_FLAG,
			TITLE,
			PLANNED_FLAG,
		])

		expect(code).toBe(1)
		expect(settle).toHaveBeenCalledWith('7', PLAN, undefined)
		expect(issue_edit_title).not.toHaveBeenCalled()
		expect(issue_edit_body).not.toHaveBeenCalled()
		expect(issue_add_label).not.toHaveBeenCalled()
		expect(run_from_plan).not.toHaveBeenCalled()
	})
})

describe('issue_plan_cli.run — a plan with no backtick code span is refused before any write', () => {
	it('refuses a plan whose paths are plain text and says to backtick them', async () => {
		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAIN_PATH_FILE, PLANNED_FLAG])

		expect(code).toBe(1)
		expect(errors.join('\n')).toContain('backtick code span')
		expect(settle).not.toHaveBeenCalled()
		expect(issue_edit_body).not.toHaveBeenCalled()
		expect(issue_add_label).not.toHaveBeenCalled()
	})

	it('records a plan naming one backticked file', async () => {
		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])).toBe(0)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAN, undefined)
	})

	it('records a plan whose only file is a backticked extensionless one', async () => {
		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, EXTENSIONLESS_FILE])).toBe(0)
		expect(issue_edit_body).toHaveBeenCalledWith('7', EXTENSIONLESS_PLAN, undefined)
	})

	it('records a plan from another checkout though it has no backtick code span', async () => {
		foreign_of.mockReturnValue(OTHER_REPO)

		const code = await issue_plan_cli.run([
			'7',
			BODY_FILE_FLAG,
			PLAIN_PATH_FILE,
			'--repo',
			OTHER_REPO,
		])

		expect(code).toBe(0)
		expect(issue_edit_body).toHaveBeenCalledWith('7', PLAIN_PATH_PLAN, OTHER_REPO)
	})
})

describe('issue_plan_cli.run — --planned sends the planning notification', () => {
	it('notifies with the plan, the title and the repository once the label is applied', async () => {
		const argv = ['7', BODY_FILE_FLAG, PLAN_FILE, TITLE_FLAG, TITLE, PLANNED_FLAG]

		expect(await issue_plan_cli.run([...argv, `--repo=${OTHER_REPO}`])).toBe(0)

		expect(send_notice).toHaveBeenCalledWith(
			expect.objectContaining({ issue_number: '7', plan: PLAN, title: TITLE, repo: OTHER_REPO }),
			NEXT,
		)
	})

	it('prints the Next line it notifies with', async () => {
		await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG])

		expect(next_of).toHaveBeenCalledWith('7')
		expect(console.info).toHaveBeenCalledWith(NEXT)
	})

	it('prints the Next line under --no-notify without notifying', async () => {
		await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG, NO_NOTIFY_FLAG])

		expect(console.info).toHaveBeenCalledWith(NEXT)
		expect(send_notice).not.toHaveBeenCalled()
	})

	it('neither prints a Next line nor notifies without --planned', async () => {
		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])).toBe(0)

		expect(next_of).not.toHaveBeenCalled()
		expect(send_notice).not.toHaveBeenCalled()
	})

	it('does not notify when run:planned could not be applied', async () => {
		issue_add_label.mockResolvedValue(false)

		await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG])

		expect(send_notice).not.toHaveBeenCalled()
	})
})

describe('issue_plan_cli.run — the title goes first and the label last', () => {
	it('renames first and never labels an issue whose plan failed to post', async () => {
		issue_view_json.mockResolvedValue(body_json(FILLED_BODY))
		const refusal = 'comment refused'

		issue_comment.mockRejectedValue(new Error(refusal))

		const code = await issue_plan_cli.run([
			'7',
			BODY_FILE_FLAG,
			PLAN_FILE,
			TITLE_FLAG,
			TITLE,
			PLANNED_FLAG,
		])

		expect(code).toBe(1)
		expect(errors).toContain(refusal)
		expect(issue_edit_title).toHaveBeenCalledWith('7', TITLE, undefined)
		expect(issue_add_label).not.toHaveBeenCalled()
	})
})

describe('issue_plan_cli.run — --repo addresses every write to the named repository', () => {
	it('passes the repository to the title, the plan and the label', async () => {
		issue_view_json.mockResolvedValue(body_json(FILLED_BODY))

		const code = await issue_plan_cli.run([
			'7',
			BODY_FILE_FLAG,
			PLAN_FILE,
			TITLE_FLAG,
			TITLE,
			PLANNED_FLAG,
			'--repo',
			OTHER_REPO,
		])

		expect(code).toBe(0)
		expect(issue_edit_title).toHaveBeenCalledWith('7', TITLE, OTHER_REPO)
		expect(issue_view_json).toHaveBeenCalledWith('7', expect.any(String), OTHER_REPO)
		expect(issue_comment).toHaveBeenCalledWith('7', PLAN, OTHER_REPO)
		expect(clear_unverified).toHaveBeenCalledWith('7', OTHER_REPO)
		expect(issue_add_label).toHaveBeenCalledWith('7', PLANNED_LABEL, OTHER_REPO)
	})
})

describe('issue_plan_cli.run — a plan from another checkout is held as estimate-unverified', () => {
	const planned_argv = ['7', BODY_FILE_FLAG, PLAN_FILE, PLANNED_FLAG, '--repo', OTHER_REPO]

	it('marks plan:unverified without run:planned or the notification', async () => {
		foreign_of.mockReturnValue(OTHER_REPO)

		expect(await issue_plan_cli.run(planned_argv)).toBe(0)

		expect(mark_unverified).toHaveBeenCalledWith('7', OTHER_REPO)
		expect(issue_add_label).not.toHaveBeenCalled()
		expect(send_notice).not.toHaveBeenCalled()
	})
})

// joshuafolkken/kit#9921: the lane re-plans without `--planned` (fullrun step 3); left on, the label
// would have every resume read the issue as unplanned and plan it again.
describe('issue_plan_cli.run — a plan without --planned settles plan:unverified', () => {
	it('clears plan:unverified for a plan from the target checkout', async () => {
		foreign_of.mockReturnValue(undefined)

		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])).toBe(0)

		expect(clear_unverified).toHaveBeenCalledWith('7', undefined)
		expect(issue_add_label).not.toHaveBeenCalled()
	})

	it('leaves plan:unverified for a plan from another checkout', async () => {
		foreign_of.mockReturnValue(OTHER_REPO)

		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE, '--repo', OTHER_REPO])).toBe(0)

		expect(clear_unverified).not.toHaveBeenCalled()
		expect(mark_unverified).not.toHaveBeenCalled()
	})

	it('fails when the label cannot be removed', async () => {
		foreign_of.mockReturnValue(undefined)
		clear_unverified.mockResolvedValueOnce(false)

		expect(await issue_plan_cli.run(['7', BODY_FILE_FLAG, PLAN_FILE])).toBe(1)
	})
})

describe('issue_plan_cli.run — refuses a call it cannot record', () => {
	it.each([
		{ name: 'no issue number', argv: [BODY_FILE_FLAG, PLAN_FILE] },
		{ name: 'no --body-file', argv: ['7'] },
		{ name: 'an empty plan', argv: ['7', BODY_FILE_FLAG, EMPTY_FILE] },
		{ name: 'a blank --title', argv: ['7', BODY_FILE_FLAG, PLAN_FILE, TITLE_FLAG, ' '] },
		{ name: 'a blank --repo', argv: ['7', BODY_FILE_FLAG, PLAN_FILE, '--repo', ' '] },
		{ name: 'an unknown flag', argv: ['7', BODY_FILE_FLAG, PLAN_FILE, '--body', 'x'] },
	])('refuses $name with the usage line', async ({ argv }) => {
		const code = await issue_plan_cli.run(argv)

		expect(code).toBe(1)
		expect(errors).toContain(issue_plan_cli.USAGE)
		expect(issue_view_json).not.toHaveBeenCalled()
	})

	it('refuses a plan without the existing-consumers section before any write', async () => {
		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, NO_CONSUMERS_FILE, PLANNED_FLAG])

		expect(code).toBe(1)
		expect(errors.join('\n')).toContain(plan_consumers_section.HEADING)
		expect(issue_view_json).not.toHaveBeenCalled()
		expect(issue_add_label).not.toHaveBeenCalled()
	})

	it('names the resolved path when the plan file is missing', async () => {
		const code = await issue_plan_cli.run(['7', BODY_FILE_FLAG, path.join(work, 'absent.md')])

		expect(code).toBe(1)
		expect(errors.join('\n')).toContain('absent.md')
	})
})
