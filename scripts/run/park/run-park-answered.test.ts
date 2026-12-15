import type { JudgeRequest } from '#scripts/agent/answer-judge'
import type { AnswerVerdict } from '#scripts/agent/answer-verdict'
import { backlog_drive_after_merge } from '#scripts/backlog/backlog-drive-after-merge'
import { backlog_triage_adopted } from '#scripts/backlog/backlog-triage-adopted'
import type { IssueSource, SourcesRead } from '#scripts/issue/issue-sources'
import { session_language } from '#scripts/josh/session-language'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { run_park_answered } from './run-park-answered'

// joshuafolkken/kit#6531: the park's half of the shared judgment — what it prints and returns for each
// verdict. The judgment itself is a fake here; `answer-judge.test.ts` covers its launch.

const { read_mock, judge_mock } = vi.hoisted(() => ({
	read_mock: vi.fn<(issue: string) => Promise<SourcesRead>>(),
	judge_mock: vi.fn<(request: JudgeRequest) => Promise<AnswerVerdict>>(),
}))

vi.mock('#scripts/issue/issue-sources', () => ({ issue_sources: { read_sources: read_mock } }))
vi.mock('#scripts/agent/answer-judge', () => ({ answer_judge: { judge: judge_mock } }))

const ISSUE = '6531'
const DIRECTORY = '/lane/6531'
const QUESTION = '## Which source does the judgment read?'
const COMMENT: IssueSource = {
	id: 'https://github.com/joshuafolkken/kit/issues/6531#issuecomment-2',
	order: 1,
	author: 'joshuafolkken',
	created_at: '2026-11-07T00:00:00Z',
	text: '変更: 判定は issue_sources を再利用する。',
	is_automated: false,
}
const QUOTE = '判定は issue_sources を再利用する'
const ANSWERED: Extract<AnswerVerdict, { kind: 'answered' }> = {
	kind: 'answered',
	decision: 'Reuse issue_sources',
	decision_kind: 'reuse',
	evidence: [{ source: COMMENT, quote: QUOTE }],
}
const NO_WRITE = 'Nothing was labelled, commented, recorded or released.'
const RELAUNCH = '親（lane:launch 9330）'
const ANSWERED_LINE = 'already answers this question'

function printed(): string {
	return vi
		.mocked(console.error)
		.mock.calls.map((call) => String(call[0]))
		.join('\n')
}

beforeEach(() => {
	read_mock
		.mockReset()
		.mockResolvedValue({ kind: 'sources', sources: [COMMENT], untrusted_count: 0 })
	judge_mock.mockReset().mockResolvedValue({ kind: 'unanswered', reason: 'not decided' })
	vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('run_park_answered.refusal_of', () => {
	it.each([
		['ja', '答え済みかの判断を省きました'],
		['en', 'existing-answer check was skipped'],
	])('annotates an unavailable judgment in %s', async (lang, expected) => {
		vi.stubEnv(session_language.ENV_KEY, lang)
		const cause = 'usage limit: log'

		judge_mock.mockResolvedValue({ kind: 'unavailable', cause, retry: 'Retry' })

		const note = await run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)

		expect(note).toEqual({ note: expect.stringContaining(expected) })
		expect(note).toEqual({ note: expect.stringContaining(cause) })
		expect(console.error).not.toHaveBeenCalled()
		vi.unstubAllEnvs()
	})

	it('lets an unanswered question park, judging it on the trusted sources', async () => {
		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toBeUndefined()
		expect(judge_mock).toHaveBeenCalledWith({
			question: QUESTION,
			sources: [COMMENT],
			directory: DIRECTORY,
		})
		expect(console.error).not.toHaveBeenCalled()
	})

	it('refuses an answered question, printing the quote with its source and origin', async () => {
		judge_mock.mockResolvedValue(ANSWERED)

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			exit_code: 1,
		})
		expect(printed()).toContain('already answers this question — Reuse issue_sources (reuse)')
		expect(printed()).toContain(`- ${COMMENT.id} (joshuafolkken 2026-11-07T00:00:00Z): "${QUOTE}"`)
		expect(printed()).toContain('Auto-decided')
		expect(printed()).toContain(NO_WRITE)
	})
})

// joshuafolkken/kit#8726: the #8655 shape — the Issue decided on a follow-up filing only the parent can do.
function park_body(permission: string): string {
	return [
		'## Close #8655 as near the boundary, or file the follow-up?',
		'### 選択肢',
		'1. File the follow-up with needs-decision, then close #8655',
		'   - 層: A',
		`   - 必要な権限: ${permission}`,
		'2. Close #8655 as near the boundary',
		'   - 層: A',
		'   - 必要な権限: 親（issue:close）',
		'### 推奨',
		'1 the decision rule chose a follow-up Issue',
	].join('\n')
}

describe('run_park_answered.refusal_of a recommendation by permission', () => {
	it.each([
		['ja', 'Issue はこの問いに答え済みです（Reuse issue_sources）'],
		['en', 'The Issue already answers this question (Reuse issue_sources)'],
	])(
		"parks an answered question whose pick is the parent's filing, noting the decision in %s (ac-ad90d0c5)",
		async (lang, expected) => {
			vi.stubEnv(session_language.ENV_KEY, lang)
			judge_mock.mockResolvedValue(ANSWERED)

			await expect(
				run_park_answered.refusal_of(ISSUE, park_body('親（issue:file …）'), DIRECTORY),
			).resolves.toEqual({ note: expect.stringContaining(expected) })
			expect(console.error).not.toHaveBeenCalled()
			vi.unstubAllEnvs()
		},
	)

	it.each([
		['the child can run (ac-0a784e00)', 'なし'],
		['asks the parent to relaunch the lane (ac-643135cc)', RELAUNCH],
	])('still refuses an answered question whose pick %s', async (_case, permission) => {
		judge_mock.mockResolvedValue(ANSWERED)

		await expect(
			run_park_answered.refusal_of(ISSUE, park_body(permission), DIRECTORY),
		).resolves.toEqual({ exit_code: 1 })
		expect(printed()).toContain(ANSWERED_LINE)
	})
})

// joshuafolkken/kit#5085: the child's own `Auto-decided` comment answered its park question.
const RUN_COMMENT: IssueSource = { ...COMMENT, id: `${COMMENT.id}-run`, is_automated: true }
// The drive's decision comment binds although a run posted it.
const DRIVE_DECISION: IssueSource = {
	...RUN_COMMENT,
	text: `${backlog_drive_after_merge.DECISION_HEADING}\n\n${COMMENT.text}`,
}
// The parent's `backlog:triage --adopt` line binds too, posted with the run marker.
const ADOPT_DECISION: IssueSource = {
	...RUN_COMMENT,
	text: backlog_triage_adopted.text_of({ issue: ISSUE, option: 1, reason: 'keep it', done: '' }),
}

function answered_by(sources: ReadonlyArray<IssueSource>): AnswerVerdict {
	return { ...ANSWERED, evidence: sources.map((source) => ({ source, quote: QUOTE })) }
}

describe('run_park_answered.refusal_of an answer only runs wrote', () => {
	it.each([
		['ja', 'ランの書いたコメントだけ'],
		['en', 'rests only on comments a run wrote'],
	])('parks when every quote comes from a run comment, noting it in %s', async (lang, expected) => {
		vi.stubEnv(session_language.ENV_KEY, lang)
		judge_mock.mockResolvedValue(answered_by([RUN_COMMENT]))

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			note: expect.stringContaining(expected),
		})
		expect(console.error).not.toHaveBeenCalled()
		vi.unstubAllEnvs()
	})

	it.each([
		['a person and a run', [RUN_COMMENT, COMMENT]],
		['a person only', [COMMENT]],
	])('still refuses when the quotes come from %s', async (_case, sources) => {
		judge_mock.mockResolvedValue(answered_by(sources))

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			exit_code: 1,
		})
		expect(printed()).toContain(ANSWERED_LINE)
	})

	it('still refuses a relaunch pick answered only by run comments (#9361)', async () => {
		judge_mock.mockResolvedValue(answered_by([RUN_COMMENT]))

		await expect(
			run_park_answered.refusal_of(ISSUE, park_body(RELAUNCH), DIRECTORY),
		).resolves.toEqual({ exit_code: 1 })
		expect(printed()).toContain(ANSWERED_LINE)
	})
})

describe('run_park_answered.refusal_of an answer from a binding run comment', () => {
	const drive = 'the drive decision'

	it.each([
		[`a child park answered only by ${drive}`, QUESTION, DRIVE_DECISION],
		[`a relaunch park answered only by ${drive}`, park_body(RELAUNCH), DRIVE_DECISION],
		['a child park answered only by the run-marked adopt line', QUESTION, ADOPT_DECISION],
	])('still refuses %s', async (_case, question, source) => {
		judge_mock.mockResolvedValue(answered_by([source]))

		await expect(run_park_answered.refusal_of(ISSUE, question, DIRECTORY)).resolves.toEqual({
			exit_code: 1,
		})
		expect(printed()).toContain(ANSWERED_LINE)
	})

	it('parks when the run comment only cites the adopt line below its first line', async () => {
		const citing = { ...RUN_COMMENT, text: `## Park\n\nthen \`${ADOPT_DECISION.text}\`` }

		judge_mock.mockResolvedValue(answered_by([citing]))

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			note: expect.any(String),
		})
	})
})

describe('run_park_answered.refusal_of failures', () => {
	it('refuses a failed judgment with its cause and retry, before any write', async () => {
		judge_mock.mockResolvedValue({
			kind: 'failed',
			cause: 'the judgment exited 2',
			retry: 'Re-run',
		})

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			exit_code: 1,
		})
		expect(printed()).toContain(`Park failed: the judgment exited 2. ${NO_WRITE}`)
		expect(printed()).toContain(
			`Retry: Re-run (\`pnpm josh run:park ${ISSUE} --body-file <path> --outcome "<next action>"\`)`,
		)
	})

	it.each([
		[
			{ kind: 'comments-unreadable', is_retryable: true, hint: 'gh: 502' },
			'comments-unreadable — gh: 502',
		],
		[{ kind: 'trust-unknown', is_retryable: true }, 'once the Issue reads again'],
		[{ kind: 'missing', is_retryable: false }, 'check the number'],
	] as const)('refuses an unread Issue %j without judging', async (read, expected) => {
		read_mock.mockResolvedValue(read)

		await expect(run_park_answered.refusal_of(ISSUE, QUESTION, DIRECTORY)).resolves.toEqual({
			exit_code: 1,
		})
		expect(judge_mock).not.toHaveBeenCalled()
		expect(printed()).toContain(expected)
	})
})
