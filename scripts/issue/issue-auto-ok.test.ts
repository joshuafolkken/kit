import { auto_ok_kickoff_fixture, KICKOFF_PLAN } from '#scripts/auto-ok/auto-ok-kickoff-fixture'
import { describe, expect, it } from 'vitest'
import { issue_auto_ok, type AutoOkFiling } from './issue-auto-ok'
import { issue_template_section } from './issue-template-section'

// joshuafolkken/kit#3853: `issue:file` judges `auto-ok` against the criteria `run-backlog.md` records —
// the labels that keep a person in the loop and the body's declaration of whether a person's
// judgement is needed — for every filing, including one a person asked for.

const NOT_NEEDED_BODY = '## 背景\n\n- 種別: 非不具合\n- 人の判断: 不要\n'
const NEEDED_BODY = '## 背景\n\n- 種別: 非不具合\n- 人の判断: 要（外部アカウント）\n'
const UNDECLARED_BODY = '## 背景\n\n- 種別: 非不具合\n'
const BOTH_BODY = '## 背景\n\n- 人の判断: 不要\n- 人の判断: 要\n'
const FENCED_BODY = '## 背景\n\n```md\n- 人の判断: 不要\n```\n'
const OUTSIDE_BACKGROUND_BODY = '## 背景\n\n- 種別: 非不具合\n\n## 期待結果\n\n- 人の判断: 不要\n'
const DECISION_RULE = '- 判定規則: A で足りるなら A、そうでなければ B（#6403）'
const SOURCE_USER = '- 出所: user'
const EXCLUDED_LABELS = [
	'release',
	'breaking-change',
	'deferred',
	'needs-human-review',
	'epic',
	'handoff:implementing',
	'run:manual',
]

function filing_of(overrides: Partial<AutoOkFiling>): AutoOkFiling {
	return {
		is_opted_out: false,
		is_cross_repository: false,
		labels: ['route:split', 'enhancement'],
		body: NOT_NEEDED_BODY,
		...overrides,
	}
}

describe('issue_auto_ok.decide — applied', () => {
	it('does not treat an automated kickoff plan as a user prohibition', () => {
		expect(
			issue_auto_ok.decide(filing_of({ body: `${NOT_NEEDED_BODY}\n${KICKOFF_PLAN}` })).is_applied,
		).toBe(true)
	})
	it('applies auto-ok when no exclusion holds and the body declares no judgement is needed', () => {
		const decision = issue_auto_ok.decide(filing_of({}))

		expect(decision.is_applied).toBe(true)
		expect(issue_auto_ok.line_of(decision)).toBe(
			'auto-ok: applied — no exclusion holds and the body declares no judgement is needed',
		)
	})
})

describe('issue_auto_ok.opt_out_problem', () => {
	const prohibition = auto_ok_kickoff_fixture.user_prohibition()

	it('refuses an otherwise eligible opt-out without original user evidence', () => {
		expect(issue_auto_ok.opt_out_problem(filing_of({ is_opted_out: true }))).toContain(
			'verbatim prohibition',
		)
	})

	it.each([
		prohibition.replace(SOURCE_USER, '- 出所: agent'),
		prohibition.replace(SOURCE_USER, '- 出所: judgement'),
		prohibition.replace('- 参照: session:original-user-prompt', '- 参照: '),
		prohibition.replace('- 指示: この Issue は自動実行しないでください。', '- 指示: '),
		`\n## 自動実行の制約\n\`\`\`md\n${prohibition}\`\`\``,
	])('refuses unsupported evidence: %s', (evidence) => {
		expect(
			issue_auto_ok.opt_out_problem(
				filing_of({ body: `${NOT_NEEDED_BODY}${evidence}`, is_opted_out: true }),
			),
		).toBeDefined()
	})

	it.each(EXCLUDED_LABELS)(
		'preserves the existing %s exclusion without extra user evidence',
		(label) => {
			expect(
				issue_auto_ok.opt_out_problem(filing_of({ labels: [label], is_opted_out: true })),
			).toBeUndefined()
		},
	)

	it('preserves a genuine human-judgement exclusion without extra evidence', () => {
		expect(
			issue_auto_ok.opt_out_problem(filing_of({ body: NEEDED_BODY, is_opted_out: true })),
		).toBeUndefined()
	})
})

describe('issue_auto_ok.decide — withheld by the filing', () => {
	it('does not apply auto-ok when the body declares a judgement is needed', () => {
		const decision = issue_auto_ok.decide(filing_of({ body: NEEDED_BODY }))

		expect(decision.is_applied).toBe(false)
		expect(issue_auto_ok.line_of(decision)).toBe(
			'auto-ok: not applied — the body declares `- 人の判断: 要`',
		)
	})

	it('does not apply auto-ok when --no-auto-ok is declared', () => {
		const decision = issue_auto_ok.decide(filing_of({ is_opted_out: true }))

		expect(issue_auto_ok.line_of(decision)).toBe('auto-ok: not applied — --no-auto-ok declared')
	})

	it('does not apply auto-ok to a filing into another repository', () => {
		const decision = issue_auto_ok.decide(filing_of({ is_cross_repository: true }))

		expect(issue_auto_ok.line_of(decision)).toBe(
			'auto-ok: not applied — the Issue is filed to another repository',
		)
	})
})

describe('issue_auto_ok.decide — an excluded label', () => {
	it.each([...EXCLUDED_LABELS, 'Needs-Human-Review'])(
		'does not apply auto-ok to a filing labelled %s, and names the label',
		(label) => {
			const decision = issue_auto_ok.decide(filing_of({ labels: ['bug', label] }))

			expect(decision.is_applied).toBe(false)
			expect(decision.reason).toContain(`a \`${label.toLowerCase()}\` Issue`)
		},
	)
})

describe('issue_auto_ok.exclusion_of', () => {
	it('answers undefined when no label keeps a person in the loop', () => {
		expect(issue_auto_ok.exclusion_of(['enhancement', 'run:lane'])).toBeUndefined()
	})

	// joshuafolkken/kit#9921: a person's `auto-ok` on an unverified plan hands it to the lane, which
	// re-plans it in the target's tree; the filing's cross-repository hold still withholds it at filing.
	it('answers undefined for an unverified plan', () => {
		expect(issue_auto_ok.exclusion_of(['plan:unverified', 'auto-ok'])).toBeUndefined()
	})

	it('answers the first exclusion in its order', () => {
		const decision = issue_auto_ok.exclusion_of(['epic', 'release'])

		expect(decision?.reason).toBe('a `release` Issue — a release is Tier C')
	})
})

describe('issue_auto_ok.declaration_problem', () => {
	it.each([NOT_NEEDED_BODY, NEEDED_BODY])('accepts a body declaring exactly one answer', (body) => {
		expect(issue_auto_ok.declaration_problem(body)).toBeUndefined()
	})

	it.each([UNDECLARED_BODY, BOTH_BODY, FENCED_BODY, OUTSIDE_BACKGROUND_BODY])(
		'refuses a body without exactly one declaration under the background, naming how to write it',
		(body) => {
			const problem = issue_auto_ok.declaration_problem(body)

			expect(problem).toContain('`- 人の判断: 不要`')
			expect(problem).toContain('`- 人の判断: 要（<which one>）`')
		},
	)

	it('limits the needed judgement to one required before merge, pointing at the criterion', () => {
		const problem = issue_auto_ok.declaration_problem(UNDECLARED_BODY)

		expect(problem).toContain('is needed before merge')
		expect(problem).toContain(issue_template_section.pointer('judgement'))
	})
})

describe('issue_auto_ok.declares_judgement_needed', () => {
	it.each([NEEDED_BODY, '## 背景\n\n- 人の判断: 要\n'])(
		'reads a needed declaration, with or without its reason: %s',
		(body) => {
			expect(issue_auto_ok.declares_judgement_needed(body)).toBe(true)
		},
	)

	it.each([NOT_NEEDED_BODY, UNDECLARED_BODY])('reads no need otherwise: %s', (body) => {
		expect(issue_auto_ok.declares_judgement_needed(body)).toBe(false)
	})
})

describe('issue_auto_ok.decision_problem', () => {
	it.each([
		`${NEEDED_BODY}${DECISION_RULE}`,
		`${NEEDED_BODY}${DECISION_RULE}`.replaceAll('\n', '\r\n'),
	])('refuses human judgement beside a decision rule citing a measurement Issue', (body) => {
		expect(issue_auto_ok.decision_problem(body)).toContain('- 人の判断: 不要')
	})

	it.each([
		`${NOT_NEEDED_BODY}${DECISION_RULE}`,
		NEEDED_BODY,
		`${NEEDED_BODY}- 判定規則: A で足りるなら A、そうでなければ B`,
		`${NEEDED_BODY}- 計測参照: #6403\n- 判定規則: A で足りるなら A`,
		`${NEEDED_BODY}\`\`\`md\n${DECISION_RULE}\n\`\`\``,
		`${NEEDED_BODY}~~~md\n${DECISION_RULE}\n~~~`,
		`${NEEDED_BODY}    ${DECISION_RULE}`,
		`${NEEDED_BODY}## 期待結果\n${DECISION_RULE}`,
	])('accepts a body without a conflicting background declaration: %s', (body) => {
		expect(issue_auto_ok.decision_problem(body)).toBeUndefined()
	})
})

describe('issue_auto_ok.judgement_reason', () => {
	it('reads the reason a needed declaration gives', () => {
		expect(issue_auto_ok.judgement_reason(NEEDED_BODY)).toBe('（外部アカウント）')
	})

	it.each([NOT_NEEDED_BODY, UNDECLARED_BODY, BOTH_BODY])(
		'is undefined unless judgement is needed: %s',
		(body) => {
			expect(issue_auto_ok.judgement_reason(body)).toBeUndefined()
		},
	)
})
