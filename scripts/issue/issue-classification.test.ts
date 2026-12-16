import { describe, expect, it } from 'vitest'
import { defect_origin_line } from './defect-origin-line'
import { issue_classification } from './issue-classification'
import { BREAKING_CHANGE_LABEL, BUG_LABEL, ENHANCEMENT_LABEL } from './issue-labels'

const BODY = '## 背景\n\n'
const EXISTING = ['route:split', 'run:lane']
const NON_BUG = '- 種別: 非不具合'
const BUG_ENHANCEMENT_CONFLICT = 'bug and enhancement declarations cannot be combined'
const BUG_CLASSIFICATION_CONFLICT = 'conflicting bug classifications'
const MISSING_BUG_CLASSIFICATION = 'missing bug classification'
const FEATURE_IMPROVEMENT = '- 目的: 機能改善'
const BREAKING_CHANGE = '- 互換性: 破壊的変更'
const BUG = '- 種別: 不具合'
const ORIGIN = '- 原因: #4201'

describe('issue classification', () => {
	it.each([
		{ declaration: '- 目的: 機能追加', labels: [ENHANCEMENT_LABEL] },
		{ declaration: FEATURE_IMPROVEMENT, labels: [ENHANCEMENT_LABEL] },
		{ declaration: '- 目的: 時間短縮', labels: [ENHANCEMENT_LABEL] },
		{ declaration: BREAKING_CHANGE, labels: [BREAKING_CHANGE_LABEL] },
		{ declaration: '- 種別: 不具合', labels: ['bug'] },
		{
			declaration: '- 目的: 機能追加\n- 互換性: 破壊的変更',
			labels: [ENHANCEMENT_LABEL, BREAKING_CHANGE_LABEL],
		},
	])('classifies $declaration from the body', ({ declaration, labels }) => {
		expect(issue_classification.required_labels(`${BODY}${declaration}\n`)).toEqual(labels)
	})

	it.each([
		'修理: enhancement という単語がタイトルにある',
		'- 種別: 文書整備',
		'- 種別: 依存更新',
		'- 種別: 保守作業',
		'- 互換性: 維持',
		'説明: - 目的: 機能追加',
	])('does not infer labels from %s', (description) => {
		expect(issue_classification.required_labels(`${BODY}${description}\n`)).toEqual([])
	})

	it('ignores classification declarations in the reproduction section', () => {
		const body = `${BODY}## 再現\n\n- 目的: 機能追加\n- 互換性: 破壊的変更\n`

		expect(issue_classification.required_labels(body)).toEqual([])
	})

	it('rejects conflicting bug and enhancement declarations', () => {
		const body = `${BODY}- 種別: 不具合\n${ORIGIN}\n- 目的: 機能改善\n`

		expect(issue_classification.problems(body)).toEqual([BUG_ENHANCEMENT_CONFLICT])
	})
})

describe('explicit bug classification', () => {
	it.each([
		'配布済みフックが作業ディレクトリによって実行されない',
		'サブディレクトリから起動すると監査が走らない',
	])('requires a bug decision even when the body describes a failure: %s', (description) => {
		expect(issue_classification.problems(`${BODY}${description}\n`)).toContain(
			MISSING_BUG_CLASSIFICATION,
		)
	})

	it('accepts an explicit non-bug decision without adding a bug label', () => {
		const body = `${BODY}${NON_BUG}\n- 目的: 機能改善\n`

		expect(issue_classification.problems(body)).toEqual([])
		expect(issue_classification.labels_for(body, EXISTING)).toEqual([
			...EXISTING,
			ENHANCEMENT_LABEL,
		])
	})

	it('rejects contradictory bug decisions', () => {
		expect(issue_classification.problems(`${BODY}- 種別: 不具合\n${NON_BUG}\n`)).toContain(
			BUG_CLASSIFICATION_CONFLICT,
		)
	})

	it('reports both conflicts in one check', () => {
		const body = `${BODY}- 種別: 不具合\n${ORIGIN}\n${NON_BUG}\n- 目的: 機能改善\n`

		expect(issue_classification.problems(body)).toEqual([
			BUG_CLASSIFICATION_CONFLICT,
			BUG_ENHANCEMENT_CONFLICT,
		])
	})
})

describe('defect origin line', () => {
	it('refuses a bug body that names no origin', () => {
		expect(issue_classification.problems(`${BODY}${BUG}\n`)).toEqual([
			defect_origin_line.missing_origin(),
		])
	})

	it('accepts a bug body that declares its origin', () => {
		expect(issue_classification.problems(`${BODY}${BUG}\n${ORIGIN}\n`)).toEqual([])
	})

	it('refuses an untraced bug body with no reproduction', () => {
		expect(issue_classification.problems(`${BODY}${BUG}\n- 原因: 不明（追えない）\n`)).toEqual([
			defect_origin_line.missing_reproduction(),
		])
	})
})

describe('fenced classification examples', () => {
	it('ignores a background heading and bug declaration inside a fenced example', () => {
		const body = `\`\`\`md\n## 背景\n- 種別: 不具合\n\`\`\`\n## 背景\n${NON_BUG}\n`

		expect(issue_classification.required_labels(body)).toEqual([])
		expect(issue_classification.problems(body)).toEqual([])
	})

	it.each([FEATURE_IMPROVEMENT, BREAKING_CHANGE])(
		'ignores %s inside a fenced example',
		(declaration) => {
			const body = `${BODY}${NON_BUG}\n\`\`\`md\n${declaration}\n\`\`\`\n`

			expect(issue_classification.required_labels(body)).toEqual([])
		},
	)

	it('ignores non-bug declarations inside fenced examples', () => {
		const body = `${BODY}\`\`\`md\n${NON_BUG}\n\`\`\`\n`

		expect(issue_classification.problems(body)).toContain(MISSING_BUG_CLASSIFICATION)
	})

	it('uses real declarations when a fenced example disagrees', () => {
		const body = `${BODY}- 種別: 不具合\n${ORIGIN}\n~~~md\n${NON_BUG}\n~~~\n`

		expect(issue_classification.problems(body)).toEqual([])
		expect(issue_classification.required_labels(body)).toEqual(['bug'])
	})

	it('keeps a fence open when a closing marker has an info string', () => {
		const body = `${BODY}\`\`\`md\n\`\`\`md\n${NON_BUG}\n\`\`\`\n- 種別: 不具合\n${ORIGIN}\n`

		expect(issue_classification.problems(body)).toEqual([])
		expect(issue_classification.required_labels(body)).toEqual(['bug'])
	})
})

describe('indented classification examples', () => {
	it('ignores non-bug declarations inside indented code', () => {
		const body = `${BODY}    ${NON_BUG}\n`

		expect(issue_classification.problems(body)).toContain(MISSING_BUG_CLASSIFICATION)
	})

	it('treats a four-space indented marker as code rather than a fence', () => {
		expect(issue_classification.problems(`${BODY}    \`\`\`\n${NON_BUG}\n`)).toEqual([])
		expect(issue_classification.problems(`${BODY}   \`\`\`\n${NON_BUG}\n`)).toContain(
			MISSING_BUG_CLASSIFICATION,
		)
	})
})

describe('release classification at filing', () => {
	const OTHER_CHANGE_LINE = '- リリース分類: other-change'
	const RELEASE_REFUSAL = 'Choose one release classification'

	it('files a body with an improvement aim unchanged', () => {
		const body = `${BODY}${NON_BUG}\n${FEATURE_IMPROVEMENT}\n`

		expect(issue_classification.with_release_classification(body)).toBe(body)
		expect(issue_classification.problems(body)).toEqual([])
	})

	it('writes other-change under a non-bug body that declares nothing else', () => {
		const body = `${BODY}${NON_BUG}\n- 人の判断: 不要\n`

		expect(issue_classification.with_release_classification(body)).toBe(
			`${BODY}${NON_BUG}\n${OTHER_CHANGE_LINE}\n- 人の判断: 不要\n`,
		)
		expect(issue_classification.problems(body)).toEqual([])
	})

	it('refuses a bug body that also declares enhancement', () => {
		const body = `${BODY}${BUG}\n${ORIGIN}\n- リリース分類: enhancement\n`

		expect(issue_classification.with_release_classification(body)).toBe(body)
		expect(issue_classification.problems(body)).toEqual([expect.stringContaining(RELEASE_REFUSAL)])
	})
})

describe('issue classification with existing labels', () => {
	it('preserves route and depth while adding each missing classification once', () => {
		const body = `${BODY}- 目的: 機能改善\n- 互換性: 破壊的変更\n`

		expect(issue_classification.labels_for(body, EXISTING)).toEqual([
			...EXISTING,
			ENHANCEMENT_LABEL,
			BREAKING_CHANGE_LABEL,
		])
		expect(issue_classification.labels_for(body, [...EXISTING, 'Enhancement'])).toEqual([
			...EXISTING,
			'Enhancement',
			BREAKING_CHANGE_LABEL,
		])
	})
})

describe('issue_classification.kind_label_changes', () => {
	const bug = `${BODY}- 種別: 不具合\n- 原因: #12\n`
	const feature = `${BODY}${NON_BUG}\n- 目的: 機能追加\n- 互換性: 破壊的変更\n`

	it('adds bug and removes enhancement for a defect body', () => {
		expect(issue_classification.kind_label_changes(bug, [...EXISTING, 'Enhancement'])).toEqual({
			add: [BUG_LABEL],
			remove: ['Enhancement'],
		})
	})

	it('adds enhancement and removes bug, never touching breaking-change', () => {
		const existing = [BUG_LABEL, BREAKING_CHANGE_LABEL]

		expect(issue_classification.kind_label_changes(feature, existing)).toEqual({
			add: [ENHANCEMENT_LABEL],
			remove: [BUG_LABEL],
		})
	})

	it('removes both kind labels for a non-defect with no purpose', () => {
		const other = `${BODY}${NON_BUG}\n- リリース分類: other-change\n`

		expect(issue_classification.kind_label_changes(other, ['BUG', BREAKING_CHANGE_LABEL])).toEqual({
			add: [],
			remove: ['BUG'],
		})
	})

	it('changes nothing when the labels already match', () => {
		expect(issue_classification.kind_label_changes(bug, [BUG_LABEL])).toEqual({
			add: [],
			remove: [],
		})
	})
})
