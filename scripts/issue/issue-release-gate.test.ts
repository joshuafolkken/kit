import { afterEach, describe, expect, it } from 'vitest'
import { issue_lint_cli } from './issue-lint-cli'
import { issue_not_before } from './issue-not-before'
import { issue_release_gate } from './issue-release-gate'

// An issue that builds on a fix waits until the latest published release contains the pull request that
// made it, not until that pull request merges (joshuafolkken/kit#9718).

const PR = 9715

function body_with(line: string): string {
	return `## 背景\n\n- 種別: 非不具合\n- 規模見積もり: 約 1 ファイル / 10 行（テスト除く）\n${line}\n\n## 現象\n\n## 期待結果\n\n## 受け入れ条件\n`
}

const GATED_BODY = body_with(`- 実施可能リリース: #${String(PR)}`)

afterEach(() => {
	issue_release_gate.reset()
})

describe('issue_release_gate.wait_of', () => {
	it('declares nothing for a body without the line', () => {
		expect(issue_release_gate.wait_of(body_with(''))).toBeUndefined()
		expect(issue_release_gate.wait_of()).toBeUndefined()
	})

	it('waits as unread before any prime', () => {
		expect(issue_release_gate.wait_of(GATED_BODY)).toStrictEqual({ kind: 'unread', cited: PR })
	})

	it('waits as unreleased once read without a release', () => {
		issue_release_gate.record(PR, false)

		expect(issue_release_gate.wait_of(GATED_BODY)).toStrictEqual({ kind: 'unreleased', cited: PR })
	})

	it('releases the body once a published release contains the pull request', () => {
		issue_release_gate.record(PR, true)

		expect(issue_release_gate.wait_of(GATED_BODY)).toBeUndefined()
	})

	it('reads a failed read as unread again', () => {
		issue_release_gate.record(PR, false)
		issue_release_gate.record(PR, undefined)

		expect(issue_release_gate.wait_of(GATED_BODY)?.kind).toBe('unread')
	})

	it('ignores a line outside the background section', () => {
		expect(
			issue_release_gate.wait_of(`## 現象\n\n- 実施可能リリース: #${String(PR)}\n`),
		).toBeUndefined()
	})
})

describe('issue_release_gate.reason_of', () => {
	it.each([
		['unread', `until the release of #${String(PR)} is read`],
		['unreleased', `until a published release contains #${String(PR)}`],
	] as const)('says why a %s body waits', (kind, reason) => {
		expect(issue_release_gate.reason_of({ kind, cited: PR })).toBe(reason)
	})
})

describe('issue_release_gate.unread_of', () => {
	it('names each cited pull request once, and none read released', () => {
		const other = body_with('- 実施可能リリース: #9716')

		expect(issue_release_gate.unread_of([GATED_BODY, GATED_BODY, other])).toStrictEqual([PR, 9716])
		issue_release_gate.record(PR, true)
		expect(issue_release_gate.unread_of([GATED_BODY, other])).toStrictEqual([9716])
	})

	it('reads an unreleased one again', () => {
		issue_release_gate.record(PR, false)

		expect(issue_release_gate.unread_of([GATED_BODY])).toStrictEqual([PR])
	})
})

describe('issue_not_before with a release gate', () => {
	it('holds the issue until the release is read published', () => {
		expect(issue_not_before.is_due(GATED_BODY)).toBe(false)
		expect(issue_not_before.waiting_reason(GATED_BODY)).toBe(
			`until the release of #${String(PR)} is read`,
		)
		issue_release_gate.record(PR, false)
		expect(issue_not_before.waiting_reason(GATED_BODY)).toBe(
			`until a published release contains #${String(PR)}`,
		)
		issue_release_gate.record(PR, true)
		expect(issue_not_before.is_due(GATED_BODY)).toBe(true)
		expect(issue_not_before.waiting_reason(GATED_BODY)).toBeUndefined()
	})
})

describe('the release gate in issue:lint', () => {
	it('accepts the declaration', () => {
		expect(issue_lint_cli.problems(GATED_BODY)).toEqual([])
	})

	it.each(['9715', '#9715 のマージ後', '#0', ''])(
		'refuses %j with a line ready to paste',
		(value) => {
			const [found = ''] = issue_lint_cli.problems(body_with(`- 実施可能リリース: ${value}`))
			const example = found.split('\n').at(-1) ?? ''

			expect(found).toContain('#<PR>')
			expect(issue_lint_cli.problems(body_with(example))).toEqual([])
		},
	)

	it('refuses the condition written as its own heading', () => {
		const found = issue_lint_cli.problems(`${GATED_BODY}\n## 実施可能リリース\n\n#${String(PR)}\n`)

		expect(found).toEqual([expect.stringContaining(issue_release_gate.declaration())])
	})
})
