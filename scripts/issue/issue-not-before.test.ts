import { session_language } from '#scripts/josh/session-language'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { issue_lint_cli } from './issue-lint-cli'
import { issue_not_before } from './issue-not-before'

const DATE = '2026-10-20T09:30Z'
const NOW_BEFORE = Date.parse('2026-10-20T09:29Z')
const NOW_AFTER = Date.parse('2026-10-20T09:31Z')

function body_with(line: string): string {
	return `## 背景\n\n- 種別: 非不具合\n- 規模見積もり: 約 1 ファイル / 10 行（テスト除く）\n${line}\n\n## 現象\n\n## 期待結果\n\n## 受け入れ条件\n`
}

const DATED_BODY = body_with(`- 実施可能日: ${DATE}`)

describe('issue_not_before.is_due', () => {
	it('is not due before the declared time', () => {
		expect(issue_not_before.is_due(DATED_BODY, NOW_BEFORE)).toBe(false)
	})

	it('is due from the declared time on', () => {
		expect(issue_not_before.is_due(DATED_BODY, Date.parse(DATE))).toBe(true)
		expect(issue_not_before.is_due(DATED_BODY, NOW_AFTER)).toBe(true)
	})

	it('is due when the body declares no time, or has no body', () => {
		expect(issue_not_before.is_due(body_with(''), NOW_BEFORE)).toBe(true)
		expect(issue_not_before.is_due(undefined, NOW_BEFORE)).toBe(true)
	})

	it('ignores a declaration outside the background section', () => {
		const body = `${body_with('')}\n- 実施可能日: ${DATE}\n`

		expect(issue_not_before.is_due(body, NOW_BEFORE)).toBe(true)
	})
})

// joshuafolkken/kit#9800: one module instance, the language switched under it — no `resetModules`,
// which would re-read the heading at import and pass even with a module const.
describe('issue_not_before under a session language that changes after import', () => {
	const EN_BODY = `## Background\n\n- Not before: ${DATE}\n`
	const JA_BODY = `## 背景\n\n- 実施可能日: ${DATE}\n`
	const AT_MS = Date.parse('2026-10-21T09:00Z')

	afterEach(() => {
		vi.unstubAllEnvs()
	})

	it('reads the dated wait from a body in the language of each call', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		expect(issue_not_before.waiting_date(EN_BODY, NOW_BEFORE)).toBe(DATE)
		vi.stubEnv(session_language.ENV_KEY, 'ja')
		expect(issue_not_before.waiting_date(JA_BODY, NOW_BEFORE)).toBe(DATE)
	})

	it('writes the heading and declaration of the language of each call', () => {
		vi.stubEnv(session_language.ENV_KEY, 'en')
		expect(issue_not_before.with_date('Body', AT_MS)).toBe(
			'Body\n\n## Background\n\n- Not before: 2026-10-21T09:00Z\n',
		)
		vi.stubEnv(session_language.ENV_KEY, 'ja')
		expect(issue_not_before.with_date('Body', AT_MS)).toBe(
			'Body\n\n## 背景\n\n- 実施可能日: 2026-10-21T09:00Z\n',
		)
	})
})

describe('issue_not_before.waiting_ms', () => {
	it('is the declared time while it is ahead', () => {
		expect(issue_not_before.waiting_ms(DATED_BODY, NOW_BEFORE)).toBe(Date.parse(DATE))
	})

	it('is undefined once due, with no declaration, or with a malformed one', () => {
		expect(issue_not_before.waiting_ms(DATED_BODY, NOW_AFTER)).toBeUndefined()
		expect(issue_not_before.waiting_ms(body_with(''), NOW_BEFORE)).toBeUndefined()
		expect(
			issue_not_before.waiting_ms(body_with('- 実施可能日: 2026-02-30T09:30Z'), 0),
		).toBeUndefined()
	})
})

describe('issue_not_before.waiting_date', () => {
	it('is the declared time as written while it is ahead', () => {
		expect(issue_not_before.waiting_date(DATED_BODY, NOW_BEFORE)).toBe(DATE)
	})

	it('is undefined once due, or with no declaration', () => {
		expect(issue_not_before.waiting_date(DATED_BODY, NOW_AFTER)).toBeUndefined()
		expect(issue_not_before.waiting_date(body_with(''), NOW_BEFORE)).toBeUndefined()
	})
})

describe('issue_not_before.waiting_reason', () => {
	it('names the time before it is due', () => {
		expect(issue_not_before.waiting_reason(DATED_BODY, NOW_BEFORE)).toBe(`not before ${DATE}`)
		expect(issue_not_before.waiting_reason(DATED_BODY, NOW_BEFORE, 'en')).toBe(`not before ${DATE}`)
	})

	it('words the time in Japanese for ja, keeping the date as declared', () => {
		expect(issue_not_before.waiting_reason(DATED_BODY, NOW_BEFORE, 'ja')).toBe(`${DATE} 以降`)
	})

	it('says nothing once it is due', () => {
		expect(issue_not_before.waiting_reason(DATED_BODY, NOW_AFTER)).toBeUndefined()
	})
})

describe('the start-time declaration in issue:lint', () => {
	it('accepts the UTC spelling', () => {
		expect(issue_lint_cli.problems(DATED_BODY)).toEqual([])
	})

	it.each([
		'2026-10-20',
		'2026-10-20T09:30+09:00',
		'2026-13-40T09:30Z',
		'2026-02-30T09:30Z',
		'2026-10-20T24:00Z',
		'',
	])('refuses %j', (value) => {
		const found = issue_lint_cli.problems(body_with(`- 実施可能日: ${value}`))

		expect(found).toEqual([expect.stringContaining('YYYY-MM-DDTHH:MMZ')])
	})

	// joshuafolkken/kit#5225: the refusal's last line is an example the lint admits as pasted.
	it('ends the refusal in a one-line example the lint admits', () => {
		const [found = ''] = issue_lint_cli.problems(body_with('- 実施可能日: tomorrow'))
		const example = found.split('\n').at(-1) ?? ''

		expect(example).toMatch(/^- 実施可能日: \d{4}-/u)
		expect(issue_lint_cli.problems(body_with(example))).toEqual([])
	})
})

// joshuafolkken/kit#6007: a measurement follow-up's calendar wait is capped at a week from filing.
describe('the start-time declaration of a measurement follow-up', () => {
	const FILED = Date.parse('2026-11-03T00:00Z')
	const ABSENT = '- 計測宣言なし: Actions の記録を読む'
	const CONDITION = '- 実施可能条件: #4426 のマージ後 10 マージ'

	function measured_with(date: string): string {
		return body_with(`${ABSENT}\n- 実施可能日: ${date}`)
	}

	it.each(['2026-11-10T00:00Z', '2026-11-04T09:00Z'])('accepts %j, within a week', (date) => {
		expect(issue_not_before.problems(measured_with(date), FILED)).toEqual([])
	})

	it('refuses a date past a week and ends in a date a week after filing', () => {
		const [found = '', ...rest] = issue_not_before.problems(
			measured_with('2026-11-10T00:01Z'),
			FILED,
		)
		const example = found.split('\n').at(-1) ?? ''

		expect(rest).toEqual([])
		expect(example).toBe('- 実施可能日: 2026-11-10T00:00Z')
		expect(issue_not_before.problems(body_with(`${ABSENT}\n${example}`), FILED)).toEqual([])
	})

	it('suggests a date inside the week when filed mid-minute', () => {
		const late = FILED + 30_000
		const [found = ''] = issue_not_before.problems(measured_with('2026-11-11T00:00Z'), late)
		const suggested = measured_with(found.slice(-'2026-11-10T00:00Z'.length))

		expect(issue_not_before.problems(suggested, late)).toEqual([])
	})

	it('refuses the date beside a sample condition', () => {
		const body = body_with(`${ABSENT}\n- 実施可能日: 2026-11-04T00:00Z\n${CONDITION}`)

		expect(issue_lint_cli.problems(body)).toEqual([expect.stringContaining('not both')])
	})

	it('leaves a body without a measure declaration to the calendar', () => {
		const body = body_with(`- 実施可能日: 2099-01-01T09:00Z\n${CONDITION}`)

		expect(issue_not_before.problems(body, FILED)).toEqual([])
	})
})

describe('a start condition written as its own heading in issue:lint', () => {
	// The body #4430 was filed with: a free-text condition under its own heading, never read.
	const ISSUE_4430_BODY = `${body_with('')}\n## 実施可能条件\n\n#4426 のマージ後に、マージが 30 件以上ある\n`
	const CONDITION_LINE = '`- 実施可能条件: #<PR> のマージ後 <K> マージ`'
	const DATE_LINE = '`- 実施可能日: YYYY-MM-DDTHH:MMZ`'

	it('refuses the condition heading and shows the background declaration', () => {
		expect(issue_lint_cli.problems(ISSUE_4430_BODY)).toEqual([
			expect.stringContaining(CONDITION_LINE),
		])
	})

	it.each([
		['### 実施可能日', DATE_LINE],
		['## 実施可能日（UTC）', DATE_LINE],
		['# 実施可能条件', CONDITION_LINE],
	])('refuses the heading %j and shows the background declaration', (heading, declaration) => {
		const body = `${body_with('')}\n${heading}\n\n${DATE}\n`

		expect(issue_lint_cli.problems(body)).toEqual([expect.stringContaining(declaration)])
	})

	it('reads a line that only starts with a hash as no heading', () => {
		const body = `${body_with('')}\n#実施可能条件\n`

		expect(issue_lint_cli.problems(body)).toEqual([])
	})

	it('accepts the declaration lines under the background heading alone', () => {
		const body = body_with(`- 実施可能日: ${DATE}\n- 実施可能条件: #4426 のマージ後 30 マージ`)

		expect(issue_lint_cli.problems(body)).toEqual([])
	})

	it('ignores the heading inside a code fence', () => {
		const body = `${body_with('')}\n\`\`\`md\n## 実施可能条件\n\`\`\`\n`

		expect(issue_lint_cli.problems(body)).toEqual([])
	})
})

describe('a prose wait line under the background heading in issue:lint', () => {
	const PROSE_WAIT = '`待ち:` line under `## 背景` is not read'
	const BLOCKED_BY = 'pnpm josh backlog:triage --apply <N> --blocked-by <M>'

	it.each(['- 待ち: blocked by #1', '* 待ち: blocked by #1', '- 待ち： #1 のマージ', '待ち: #1'])(
		'refuses %j and lists the declarations that are read',
		(line) => {
			const [problem] = issue_lint_cli.problems(body_with(line))

			expect(problem).toContain(PROSE_WAIT)
			expect(problem).toContain('- 実施可能日: YYYY-MM-DDTHH:MMZ')
			expect(problem).toContain('- 実施可能条件: #<PR> のマージ後 <K> マージ')
			expect(problem).toContain('- 実施可能リリース: #<PR>')
			expect(problem).toContain(BLOCKED_BY)
		},
	)

	it.each(['- 着手は #1 の待ちが明けてから', 'blocked by #1', '- blocked by #1 のため保留'])(
		'accepts %j',
		(line) => {
			expect(issue_lint_cli.problems(body_with(line))).toEqual([])
		},
	)

	it('ignores the line inside a code fence', () => {
		const body = body_with('```md\n- 待ち: blocked by #1\n```')

		expect(issue_lint_cli.problems(body)).toEqual([])
	})

	it('ignores the line in another section', () => {
		const body = `${body_with('')}\n## 備考\n\n- 待ち: blocked by #1\n`

		expect(issue_lint_cli.problems(body)).toEqual([])
	})
})

// joshuafolkken/kit#8128: `run:observe` writes and drops its next sample time through `with_date`.
describe('issue_not_before.with_date', () => {
	const NEXT = Date.parse('2026-10-20T10:00:20Z')
	const NEXT_MINUTE = '2026-10-20T10:01Z'

	it('replaces the declared time with the next one, rounded up to the minute', () => {
		const body = issue_not_before.with_date(DATED_BODY, NEXT)

		expect(issue_not_before.waiting_date(body, NOW_AFTER)).toBe(NEXT_MINUTE)
		expect(body.match(/実施可能日/gu)).toHaveLength(1)
		expect(body).toContain('- 種別: 非不具合')
	})

	it('adds the declaration to a background section that has none', () => {
		const body = issue_not_before.with_date(body_with(''), NEXT)

		expect(issue_not_before.waiting_ms(body, NOW_AFTER)).toBe(Date.parse(NEXT_MINUTE))
	})

	it('adds a background section to a body without one', () => {
		const body = issue_not_before.with_date('## 概要\n\ntext\n', NEXT)

		expect(issue_not_before.waiting_date(body, NOW_AFTER)).toBe(NEXT_MINUTE)
	})

	it('drops the declaration with no time and leaves the rest', () => {
		const body = issue_not_before.with_date(DATED_BODY, undefined)

		expect(issue_not_before.is_due(body, NOW_BEFORE)).toBe(true)
		expect(body).not.toContain('実施可能日')
		expect(body).toContain('## 現象')
		expect(issue_not_before.with_date('## 概要\n', undefined)).toBe('## 概要\n')
	})
})
