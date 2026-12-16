import {
	AUTO_OK_LABEL,
	DEFERRED_LABEL,
	RUN_LANE_LABEL,
	RUN_MANUAL_LABEL,
} from '#scripts/issue/issue-labels'
import { issue_publication_state } from '#scripts/issue/issue-publication-state'
import { session_language } from '#scripts/josh/session-language'
import { run_event_stream_emit } from '#scripts/run/event/run-event-stream-emit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAILURE_EXIT_CODE, SUCCESS_EXIT_CODE } from './auto-ok-fixture'
import { auto_ok_judge_fixture, DECLINED, OWED_NUMBER } from './auto-ok-judge-fixture'
import { auto_ok_judge_write } from './auto-ok-judge-write'

vi.mock('#scripts/gh/git-gh-command', () => ({
	git_gh_command: {
		issue_get_labels_and_body: vi.fn(),
		issue_apply_label: vi.fn(),
		issue_comment: vi.fn(),
	},
}))

const { git_gh_command } = await import('#scripts/gh/git-gh-command')
const read_issue = vi.mocked(git_gh_command.issue_get_labels_and_body)
const apply_label = vi.mocked(git_gh_command.issue_apply_label)
const post_comment = vi.mocked(git_gh_command.issue_comment)
const emit = vi.spyOn(run_event_stream_emit, 'emit')
const ISSUE = String(OWED_NUMBER)
const { labels_and_body } = auto_ok_judge_fixture

vi.spyOn(console, 'info').mockImplementation(() => undefined)
vi.spyOn(console, 'error').mockImplementation(() => undefined)

beforeEach(() => {
	apply_label.mockResolvedValue({ is_applied: true })
	post_comment.mockResolvedValue('')
	emit.mockResolvedValue()
})

afterEach(() => {
	vi.unstubAllEnvs()
})

describe('auto_ok_judge_write.apply', () => {
	it('refuses preparation discovered after the judgement listing without publishing approval', async () => {
		const body = issue_publication_state.prepare('Child plan', [AUTO_OK_LABEL])

		read_issue.mockResolvedValueOnce(JSON.stringify({ labels: [], body }))
		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
		expect(post_comment).not.toHaveBeenCalled()
	})

	it('applies the run label before auto-ok and records the judgement without a board note', async () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		read_issue.mockResolvedValueOnce(labels_and_body([]))

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(SUCCESS_EXIT_CODE)
		expect(apply_label.mock.calls.map(([, label]) => label)).toStrictEqual([
			RUN_LANE_LABEL,
			AUTO_OK_LABEL,
		])
		expect(emit).not.toHaveBeenCalled()
		expect(post_comment.mock.calls[0]?.[1]).toContain('<!-- josh:auto-ok-judged v=2 body=')
		expect(post_comment.mock.calls[0]?.[1]).toContain(`(${RUN_LANE_LABEL})`)
	})

	it.each([DEFERRED_LABEL, RUN_MANUAL_LABEL])(
		'refuses an issue that gained %s since the listing',
		async (label) => {
			read_issue.mockResolvedValueOnce(labels_and_body([label]))

			expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
			expect(apply_label).not.toHaveBeenCalled()
			expect(post_comment).not.toHaveBeenCalled()
		},
	)

	it('refuses an issue it cannot read', async () => {
		read_issue.mockResolvedValueOnce(undefined)

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
	})
})

describe("auto_ok_judge_write.apply on a body declaring a person's judgement is needed", () => {
	it('refuses with exit code 1 and writes neither a label nor a comment', async () => {
		read_issue.mockResolvedValueOnce(
			JSON.stringify({ labels: [], body: auto_ok_judge_fixture.needs_judgement_body() }),
		)

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
		expect(post_comment).not.toHaveBeenCalled()
		expect(vi.mocked(console.error).mock.lastCall?.[0]).toContain('`- 人の判断: 不要`')
	})
})

describe('auto_ok_judge_write.apply write order', () => {
	// A re-run skips an issue already carrying auto-ok, so labels landed before a failed comment would
	// leave it unrecorded for good.
	it('applies no label when the judgement comment cannot be posted', async () => {
		read_issue.mockResolvedValueOnce(labels_and_body([]))
		post_comment.mockRejectedValueOnce(new Error('offline'))

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
		expect(emit).not.toHaveBeenCalled()
	})

	// The comment is posted and `auto-ok` is not, so the listing reads the issue as judged: the refusal
	// names the explicit apply, which the missing `auto-ok` leaves open.
	it('names the retry when a label fails after the comment, and the retry writes the labels', async () => {
		const error = vi.mocked(console.error)

		read_issue.mockResolvedValueOnce(labels_and_body([RUN_LANE_LABEL]))
		apply_label.mockResolvedValueOnce({ is_applied: true })
		apply_label.mockResolvedValueOnce({ is_applied: false, reason: 'offline' })

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(FAILURE_EXIT_CODE)
		expect(error.mock.calls.at(-1)?.[0]).toContain('auto-ok:judge --apply')
		expect(emit).not.toHaveBeenCalled()

		read_issue.mockResolvedValueOnce(labels_and_body([RUN_LANE_LABEL]))

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(SUCCESS_EXIT_CODE)
		expect(apply_label).toHaveBeenLastCalledWith(ISSUE, AUTO_OK_LABEL)
	})
})

// joshuafolkken/kit#4097: a second apply to a merged issue repeated the comment.
describe('auto_ok_judge_write.apply on a settled issue', () => {
	it.each([
		['a closed issue', JSON.stringify({ state: 'CLOSED', labels: [], body: 'Fix.' })],
		['an issue already opted in', labels_and_body([AUTO_OK_LABEL])],
	])('succeeds on %s and writes nothing', async (_, read) => {
		read_issue.mockResolvedValueOnce(read)

		expect(await auto_ok_judge_write.apply(ISSUE, RUN_LANE_LABEL)).toBe(SUCCESS_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
		expect(post_comment).not.toHaveBeenCalled()
		expect(emit).not.toHaveBeenCalled()
	})
})

describe('auto_ok_judge_write.decline', () => {
	it('records the reason as a judgement comment and applies nothing', async () => {
		read_issue.mockResolvedValueOnce(labels_and_body([]))

		expect(await auto_ok_judge_write.decline(ISSUE, DECLINED.reason)).toBe(SUCCESS_EXIT_CODE)
		expect(apply_label).not.toHaveBeenCalled()
		expect(post_comment.mock.calls[0]?.[1]).toContain(DECLINED.reason)
	})

	it('fails when the judgement comment cannot be posted', async () => {
		read_issue.mockResolvedValueOnce(labels_and_body([]))
		post_comment.mockRejectedValueOnce(new Error('offline'))

		expect(await auto_ok_judge_write.decline(ISSUE, DECLINED.reason)).toBe(FAILURE_EXIT_CODE)
	})
})
