import { issue_auto_ok } from '#scripts/issue/issue-auto-ok'
import { DEFERRED_LABEL, RUN_MANUAL_LABEL } from '#scripts/issue/issue-labels'
import { session_language } from '#scripts/josh/session-language'
import { run_merge_prose } from '#scripts/run/merge/run-merge-prose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auto_ok_judge_lift } from './auto-ok-judge-lift'

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: { issue_list_comments: vi.fn(), issue_remove_label: vi.fn() },
}))

vi.mock('#scripts/gh/git-gh-issue-edits', () => ({
	git_gh_issue_edits: { body_revisions: vi.fn() },
}))

const { git_gh_command } = await import('#scripts/gh/git-gh-command')
const { git_gh_issue_edits } = await import('#scripts/gh/git-gh-issue-edits')
const list_comments = vi.mocked(git_gh_command.issue_list_comments)
const remove_label = vi.mocked(git_gh_command.issue_remove_label)
const body_revisions = vi.mocked(git_gh_issue_edits.body_revisions)
const ISSUE = '42'
const BODY = 'Fix the thing.'
const SECTION_BODY = `${BODY}\n\n${issue_auto_ok.constraint_heading()}\n\n- note\n`
const MANUAL = [RUN_MANUAL_LABEL, DEFERRED_LABEL]

vi.spyOn(console, 'info').mockImplementation(() => undefined)

beforeEach(() => {
	list_comments.mockResolvedValue('[]')
	body_revisions.mockResolvedValue([SECTION_BODY, BODY])
	remove_label.mockResolvedValue()
})

afterEach(() => {
	vi.unstubAllEnvs()
})

function park_comments(lang: string): string {
	vi.stubEnv(session_language.ENV_KEY, lang)

	return JSON.stringify([{ body: 'Earlier note.' }, { body: run_merge_prose.manual_comment('x') }])
}

describe('auto_ok_judge_lift.lift_of', () => {
	it('drops the run:manual an earlier revision section explains once the section is gone', async () => {
		expect(await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, BODY)).toStrictEqual({
			labels: [DEFERRED_LABEL],
			is_lifted: true,
		})
	})

	it('leaves labels without run:manual untouched and reads no comment', async () => {
		expect(await auto_ok_judge_lift.lift_of(ISSUE, [DEFERRED_LABEL], BODY)).toStrictEqual({
			labels: [DEFERRED_LABEL],
			is_lifted: false,
		})
		expect(list_comments).not.toHaveBeenCalled()
	})

	it('keeps run:manual while the body holds the constraint section, naming issue:body', async () => {
		const lift = await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, SECTION_BODY)

		expect(lift.is_lifted).toBe(false)
		expect(lift.problem).toContain(`pnpm josh issue:body ${ISSUE}`)
	})
})

describe('auto_ok_judge_lift.lift_of on a run:manual the filing did not apply', () => {
	it.each(['en', 'ja'])('keeps the run:manual a %s run:merge park applied', async (lang) => {
		list_comments.mockResolvedValueOnce(park_comments(lang))

		const lift = await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, BODY)

		expect(lift.labels).toStrictEqual(MANUAL)
		expect(lift.problem).toContain('run:merge')
	})

	it('keeps run:manual when the comments cannot be read', async () => {
		list_comments.mockResolvedValueOnce(undefined)

		const lift = await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, BODY)

		expect(lift.problem).toContain('could not be read')
	})

	it('keeps a typed or hand-added run:manual that no body revision explains', async () => {
		body_revisions.mockResolvedValueOnce([BODY])

		const lift = await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, BODY)

		expect(lift.labels).toStrictEqual(MANUAL)
		expect(lift.problem).toContain('a person applied it')
	})

	it('keeps run:manual when the body history cannot be read', async () => {
		body_revisions.mockResolvedValueOnce(undefined)

		const lift = await auto_ok_judge_lift.lift_of(ISSUE, MANUAL, BODY)

		expect(lift.problem).toContain('body history could not be read')
	})
})

describe('auto_ok_judge_lift.remove', () => {
	it('removes run:manual and answers no problem', async () => {
		expect(await auto_ok_judge_lift.remove(ISSUE)).toBeUndefined()
		expect(remove_label).toHaveBeenCalledWith(ISSUE, RUN_MANUAL_LABEL)
	})

	it('answers the problem when the removal fails', async () => {
		remove_label.mockRejectedValueOnce(new Error('offline'))

		expect(await auto_ok_judge_lift.remove(ISSUE)).toContain('could not remove')
	})
})
