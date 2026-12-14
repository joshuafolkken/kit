import { describe, expect, it } from 'vitest'
import { release_wait_lint } from './release-wait-lint'

function body_with(criteria: string): string {
	return `## 概要\n\nx\n\n## 受け入れ条件\n\n${criteria}\n\n## 補足\n\ny\n`
}

describe('release_wait_lint', () => {
	it('refuses the #9708 criterion and points to a split or a rewrite', () => {
		const found = release_wait_lint.problems(
			body_with('- [ ] 変更後のリリース 1 回で Release PR CI と Publish の所要時間を実測し…'),
		)

		expect(found).toHaveLength(1)
		expect(found[0]).toContain('follow-up Issue')
		expect(found[0]).toContain('rewrite')
	})

	it('refuses the #9715 criterion', () => {
		const found = release_wait_lint.problems(
			body_with('- [ ] リリース後、`theme-export-addon-pitfalls.md` の該当行に版を書き足す'),
		)

		expect(found).toHaveLength(1)
	})

	it('does not refuse the same line inside a fence', () => {
		const found = release_wait_lint.problems(body_with('```\n- [ ] リリース後に測る\n```'))

		expect(found).toStrictEqual([])
	})

	it('does not refuse a criterion that does not wait on a release', () => {
		const found = release_wait_lint.problems(body_with('- [ ] `pnpm josh gate` が通る'))

		expect(found).toStrictEqual([])
	})

	it('does not read a release mention outside the criteria section', () => {
		const found = release_wait_lint.problems(
			'## 概要\n\nリリース後に直す\n\n## 受け入れ条件\n\n- [ ] gate が通る\n',
		)

		expect(found).toStrictEqual([])
	})
})
