import { read_repo_file } from '#scripts/document/ai-document-fixture'
import { describe, expect, it } from 'vitest'
import { expected_effect_lint } from './expected-effect-lint'

// joshuafolkken/kit#3902 as filed: a run-time-shortening proposal with no expected-effect estimate.
const ISSUE_3902_BACKGROUND = [
	'## 背景',
	'',
	'- 種別: 非不具合',
	'- 目的: 機能改善',
	'- 人の判断: 不要',
	'',
	'判断基準（`review` の中央値が `ci-wait` の中央値以上）を満たしているので、実装に進める。',
	'',
]
const ISSUE_3902_REST = [
	'## 現象',
	'',
	'- 子 1 件ごとに、round-1 レビューが終わるまで CI が始まらない。',
	'',
	'## 期待結果',
	'',
	'round-1 レビューの間に CI が走る。',
	'',
	'## 受け入れ条件',
	'',
	'- [ ] `josh ship --review` が round-1 レビューの開始と同時に PR を push する',
	'',
]
const DECLARED_3902 = [
	...ISSUE_3902_BACKGROUND.slice(0, 5),
	expected_effect_lint.declaration_line(),
	...ISSUE_3902_BACKGROUND.slice(5),
	...ISSUE_3902_REST,
].join('\n')
const EXPECTED_EFFECT = [
	'## 期待効果',
	'',
	'- 効く率: 19%（round-1 が修正を出さない子）',
	'- 1 回あたりの得: 2.0 分（`ci-wait` の中央値）',
	'- 外れたときの損: CI 1 回の二重実行',
	'- 出典: `pnpm josh lane:stats` → review 中央値 6.0 分 / ci-wait 中央値 2.0 分',
	'- 内訳と原因: `pnpm josh lane:breakdown 3902` → ci-wait 2.0 分、原因は round-1 の後に始まる CI',
	'',
].join('\n')
const MISSING_HEADING = 'missing heading: ## 期待効果'

function missing_item(label: string): string {
	return `missing expected-effect item: - ${label}: <value>`
}

describe('expected-effect lint — joshuafolkken/kit#3902 regression', () => {
	it('accepts the body as filed, which declares no run-time-shortening aim', () => {
		const body = [...ISSUE_3902_BACKGROUND, ...ISSUE_3902_REST].join('\n')

		expect(expected_effect_lint.problems(body)).toEqual([])
	})

	it('rejects the body once it declares the aim without an expected-effect section', () => {
		expect(expected_effect_lint.problems(DECLARED_3902)).toEqual([MISSING_HEADING])
	})

	it('accepts the declared body once the expected-effect section is added', () => {
		expect(expected_effect_lint.problems(`${DECLARED_3902}${EXPECTED_EFFECT}`)).toEqual([])
	})
})

describe('expected-effect lint — the five items', () => {
	it.each(expected_effect_lint.ITEM_LABELS)('rejects a section without the %s line', (label) => {
		const section = EXPECTED_EFFECT.split('\n')
			.filter((line) => !line.startsWith(`- ${label}:`))
			.join('\n')

		expect(expected_effect_lint.problems(`${DECLARED_3902}${section}`)).toEqual([
			missing_item(label),
		])
	})

	it('rejects empty and placeholder values', () => {
		const section = '## 期待効果\n\n- 効く率:\n- 1 回あたりの得: <効いたときに浮く時間>\n'

		expect(expected_effect_lint.problems(`${DECLARED_3902}${section}`)).toEqual(
			expected_effect_lint.ITEM_LABELS.map((label) => missing_item(label)),
		)
	})

	it('accepts an upper-bound value that opens with <', () => {
		const section = EXPECTED_EFFECT.replace('CI 1 回の二重実行', '<1 分')

		expect(expected_effect_lint.problems(`${DECLARED_3902}${section}`)).toEqual([])
	})

	it('does not count items written inside a code fence', () => {
		const fenced = EXPECTED_EFFECT.replace('## 期待効果\n', '## 期待効果\n```\n').concat('```\n')

		expect(expected_effect_lint.problems(`${DECLARED_3902}${fenced}`)).toHaveLength(
			expected_effect_lint.ITEM_LABELS.length,
		)
	})
})

// joshuafolkken/kit#9708: a saving promised off a cause read from a stale record, never measured.
describe('expected-effect lint — the measured breakdown', () => {
	it('rejects a breakdown that names no measuring command', () => {
		const section = EXPECTED_EFFECT.replace(
			/- 内訳と原因: .*/u,
			'- 内訳と原因: 遅い 2 シャードが約 2 分延ばす（記録から）',
		)

		expect(expected_effect_lint.problems(`${DECLARED_3902}${section}`)).toEqual([
			'expected-effect item names no command that measured it (add it in backticks): - 内訳と原因',
		])
	})

	it('rejects a bare backticked name, which is no command', () => {
		const section = EXPECTED_EFFECT.replace(/- 内訳と原因: .*/u, '- 内訳と原因: `ci.yml` の偏り')

		expect(expected_effect_lint.problems(`${DECLARED_3902}${section}`)).toHaveLength(1)
	})
})

// joshuafolkken/kit#4958: `effect:audit` reads the stated values back.
describe('expected-effect lint — value_of', () => {
	it('answers the stated value, and nothing for an absent or placeholder item', () => {
		const body = `${DECLARED_3902}## 期待効果\n\n- 効く率: 9 割\n- 1 回あたりの得: <浮く時間>\n`

		expect(expected_effect_lint.value_of(body, '効く率')).toBe('9 割')
		expect(expected_effect_lint.value_of(body, '1 回あたりの得')).toBeUndefined()
		expect(expected_effect_lint.value_of(body, '外れたときの損')).toBeUndefined()
	})
})

// joshuafolkken/kit#5302: the backlog ranking reads the minutes a week off the rate and the gain.
function effect(rate: string, gain: string): string {
	return `## 期待効果\n\n- 効く率: ${rate}\n- 1 回あたりの得: ${gain}\n`
}

describe('expected-effect lint — weekly_minutes', () => {
	const MINUTES_5273 = (5 * 250) / 60
	const DIGITS = 6

	it('reads the last count of a weekly rate times the gain in seconds, as #5273 states them', () => {
		const body = effect(
			'週 23 回の全件フォールバックのうち 5 回',
			'約 250 秒（全件 294.8 秒 → 39.4 秒）',
		)

		expect(expected_effect_lint.weekly_minutes(body)).toBeCloseTo(MINUTES_5273, DIGITS)
	})

	it('divides a count over several weeks by its span', () => {
		expect(expected_effect_lint.weekly_minutes(effect('過去 2 週間で 10 回', '3 分'))).toBe(15)
		expect(expected_effect_lint.weekly_minutes(effect('2 週に 1 回', '4 分'))).toBe(2)
	})

	it('reads a gain stated in minutes', () => {
		expect(expected_effect_lint.weekly_minutes(effect('週 3 回', '2.5 分'))).toBe(7.5)
	})

	it('answers 0 for a rate that is not a weekly count, a placeholder, or no section', () => {
		expect(expected_effect_lint.weekly_minutes(`${DECLARED_3902}${EXPECTED_EFFECT}`)).toBe(0)
		expect(expected_effect_lint.weekly_minutes(effect('9 割', '約 250 秒'))).toBe(0)
		expect(expected_effect_lint.weekly_minutes(effect('週 5 回', '<浮く時間>'))).toBe(0)
		expect(expected_effect_lint.weekly_minutes(DECLARED_3902)).toBe(0)
		expect(expected_effect_lint.weekly_minutes()).toBe(0)
	})
})

describe('expected-effect lint — the declaration', () => {
	it('ignores the declaration outside the background section', () => {
		const body = [...ISSUE_3902_BACKGROUND, ...ISSUE_3902_REST].join('\n')

		expect(
			expected_effect_lint.problems(`${body}${expected_effect_lint.declaration_line()}\n`),
		).toEqual([])
	})

	it('ignores the declaration inside a code fence', () => {
		const body = [
			...ISSUE_3902_BACKGROUND.slice(0, 5),
			'```',
			expected_effect_lint.declaration_line(),
			'```',
			...ISSUE_3902_BACKGROUND.slice(5),
			...ISSUE_3902_REST,
		].join('\n')

		expect(expected_effect_lint.problems(body)).toEqual([])
	})
})

describe('issue-template.md carries the expected-effect declaration and items', () => {
	it('names the declaration, the heading and every item label the lint reads', () => {
		const template = read_repo_file('prompts/collaboration-workflow/issue-template.md')

		expect(template).toContain(expected_effect_lint.declaration_line())
		expect(template).toContain(expected_effect_lint.heading())

		for (const label of expected_effect_lint.ITEM_LABELS) expect(template).toContain(`- ${label}:`)
	})
})
