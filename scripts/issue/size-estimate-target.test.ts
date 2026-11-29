import { describe, expect, it } from 'vitest'
import { size_estimate } from './size-estimate'
import { size_estimate_target } from './size-estimate-target'

// joshuafolkken/kit#7925: the kinds a no-split reason opens with. joshuafolkken/kit#9186: a projection
// past 30 implement minutes no longer flips the filing default to split on its own.

const PROJECTION_LIMIT = 30
const RATE = { median: 20, lanes: 10 }
const GROWTH = { files: 2, lines: 2 }

function body_with(...lines: ReadonlyArray<string>): string {
	return ['## 背景', '', '- 種別: 非不具合', ...lines, '', '## 現象', '', 'x'].join('\n')
}

describe('size_estimate_target.kind_among', () => {
	it('passes only the kinds in the list it is given', () => {
		expect(size_estimate_target.kind_among('別の待ちがある — 理由', ['other_wait'])).toBe(
			'別の待ちがある',
		)
		expect(size_estimate_target.kind_among('全体が遅くなる — 理由', ['other_wait'])).toBeUndefined()
	})

	it('reads the English column and refuses a kind with no reason after it', () => {
		expect(size_estimate_target.kind_among('waits on another: x', ['other_wait'])).toBe(
			'waits on another',
		)
		expect(size_estimate_target.kind_among('waits on another —', ['other_wait'])).toBeUndefined()
	})

	it('refuses a reason that merely starts with a kind word, with no separator', () => {
		expect(
			size_estimate_target.kind_among('分けられないので 1 件にする', ['cannot_split']),
		).toBeUndefined()
	})
})

describe('size_estimate_target.KINDS', () => {
	it.each(size_estimate_target.KINDS)('reads a reason of kind %s', (kind) => {
		expect(
			size_estimate_target.kind_among(`${kind} — 理由`, [
				'cannot_split',
				'better_unsplit',
				'slower_overall',
			]),
		).toBe(kind)
	})
})

// The plan-time bodies of joshuafolkken/kit#7866 and joshuafolkken/kit#7889 — each declared a reason
// with no kind and projects past 30 implement minutes; the reason excuses the guide and the bar.
const PLAN_TIME_7866 = body_with(
	'- 規模見積もり: 約 8 ファイル / 170 行（テスト除く）',
	'- 分割しない理由: 共通の除外区間の関数・終了イベントへの除外分の保存・時間セルの表示は 1 つの振る舞いで、どれか 1 つだけでは表示も計測も変わらない中間版になる。接続記録は別の子に分けてある',
)
const PLAN_TIME_7889 = body_with(
	'- 規模見積もり: 約 11 ファイル / 190 行（テスト除く）',
	'- 分割しない理由: 送信の記録と回答の書き足しは同じ台帳の 1 行を読み書きする 1 つの形で、片方だけをマージしても待ち時間が出ない',
)

describe('size_estimate.guide_problem — a projection past 30 minutes', () => {
	it.each([PLAN_TIME_7866, PLAN_TIME_7889])(
		'passes a body within the cap whose reason excuses the guide and the bar',
		(body) => {
			const estimate = size_estimate.declared_size(body)

			expect(estimate).toBeDefined()
			if (estimate === undefined) return
			expect(size_estimate.projected_minutes(estimate, RATE, GROWTH)).toBeGreaterThan(
				PROJECTION_LIMIT,
			)
			expect(
				size_estimate.guide_problem(body, undefined, { rate: RATE, growth: GROWTH }),
			).toBeUndefined()
		},
	)

	it('keeps refusing the same body once its reason is dropped', () => {
		const unreasoned = PLAN_TIME_7889.replace(/\n- 分割しない理由: .*/u, '')

		expect(
			size_estimate.guide_problem(unreasoned, undefined, { rate: RATE, growth: GROWTH }),
		).toBeDefined()
	})
})
