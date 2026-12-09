import { session_language } from '#scripts/josh/session-language'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RETRY_PENDING_KEY } from './git-gh-comments-unreadable'
import { handle_ai_review_findings, type TelegramContext } from './git-pr-ai-review'

// joshuafolkken/kit#7669: the reviewer gate posts the session-language prose, so a `ja` session reads
// Japanese on the pull request and in the confirmation it is sent.

vi.mock('./git-gh-command', () => ({
	git_gh_command: {
		pr_get_comments: vi.fn(),
		pr_comment: vi.fn(),
	},
}))

vi.mock('#scripts/notify/telegram-notify', () => ({
	telegram_notify: { send: vi.fn(), send_or_report: vi.fn() },
}))

const { git_gh_command } = await import('./git-gh-command')
const { telegram_notify } = await import('#scripts/notify/telegram-notify')
const mocked_pr_comment = vi.mocked(git_gh_command.pr_comment)

const BRANCH = 'feature-branch'
const REASON = 'Tracked in follow-up Issue #999'
const CONTEXT: TelegramContext = {
	repo_name: 'kit',
	issue_title: 'Fix bug',
	issue_url: 'https://github.com/owner/repo/issues/1',
	pr_url: 'https://github.com/owner/repo/pull/2',
}
const AI_BLOCKER = {
	author: { login: 'claude[bot]' },
	body: '## Code Review\n\n### Issues\n\n#### Logic bug — oops\n\n```ts\nconst x = 1\n```',
	url: 'https://github.com/owner/repo/pull/2#issuecomment-1',
}
const AI_IGNORED = 'AI レビューの指摘の一部を、意図して未解決のまま残した。'
const AI_UNREADABLE = 'AI レビューのコメントを読めなかった'
const JA_REASON = `理由: ${REASON}`
const AI_UNRESOLVED = 'AI レビューの指摘が未解決のまま残っている。'
const IGNORE_ALTERNATIVE = 'ゲートが当てはまらないなら'

function posted(): string {
	return String(mocked_pr_comment.mock.calls[0]?.[1])
}

function notified(): string {
	return JSON.stringify(vi.mocked(telegram_notify.send_or_report).mock.calls)
}

beforeEach(() => {
	vi.stubEnv(session_language.ENV_KEY, 'ja')
	vi.stubEnv(RETRY_PENDING_KEY, undefined)
	mocked_pr_comment.mockResolvedValue('')
})

describe('the AI review gate in a ja session', () => {
	it('posts the ignore comment in Japanese', async () => {
		vi.mocked(git_gh_command.pr_get_comments).mockResolvedValue(JSON.stringify([AI_BLOCKER]))

		await handle_ai_review_findings({
			branch_name: BRANCH,
			ignore_reason: REASON,
			context: CONTEXT,
		})

		expect(posted()).toContain(`${AI_IGNORED}\n${JA_REASON}\n対象のコメント:`)
	})

	it('offers the ignore alternative in Japanese when a finding stops it', async () => {
		vi.mocked(git_gh_command.pr_get_comments).mockResolvedValue(JSON.stringify([AI_BLOCKER]))
		const input = { branch_name: BRANCH, ignore_reason: undefined, context: CONTEXT }

		await expect(handle_ai_review_findings(input)).rejects.toThrow(AI_UNRESOLVED)
		expect(notified()).toContain(AI_UNRESOLVED)
		expect(notified()).toContain('指摘を直して')
		expect(notified()).toContain(IGNORE_ALTERNATIVE)
	})
})

describe('the AI review gate in a ja session — comments that cannot be read', () => {
	it('stops and notifies in Japanese when the comments cannot be read', async () => {
		vi.mocked(git_gh_command.pr_get_comments).mockResolvedValue(undefined)
		const input = { branch_name: BRANCH, ignore_reason: undefined, context: CONTEXT }

		await expect(handle_ai_review_findings(input)).rejects.toThrow(AI_UNREADABLE)
		expect(notified()).toContain(AI_UNREADABLE)
		expect(notified()).toContain('コメントを読めるようになってから')
		expect(notified()).toContain(IGNORE_ALTERNATIVE)
	})

	it('records an ignore reason in Japanese when the comments cannot be read', async () => {
		vi.mocked(git_gh_command.pr_get_comments).mockResolvedValue(undefined)

		await handle_ai_review_findings({
			branch_name: BRANCH,
			ignore_reason: REASON,
			context: CONTEXT,
		})

		expect(posted()).toContain(AI_UNREADABLE)
		expect(posted()).toContain(JA_REASON)
	})
})
