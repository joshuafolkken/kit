import { describe, expect, it } from 'vitest'
import { defect_escape } from './defect-escape'

const BODY_HEAD = '## 背景\n\n- 種別: 不具合\n'
const NO_LINE = 'no escape line'
const UNKNOWN = 'unknown'
const CI_ONLY = 'ci-only'
const MOCKED = 'mocked boundary'
const SCOPED = 'out of a scoped check'
const REVIEW = 'review missed'
const NO_TEST = 'no test or check for the path'

describe('defect:report escape reason line', () => {
	it.each([
		{ line: '- 検出漏れの理由: 経路のテストが無い', reason: '経路のテストが無い' },
		{ line: '- Escape reason: no test runs the path', reason: 'no test runs the path' },
		{ line: '  - 検出漏れの理由:   前後の空白  ', reason: '前後の空白' },
	])('reads the reason off $line', ({ line, reason }) => {
		expect(defect_escape.reason(`${BODY_HEAD}${line}\n`)).toBe(reason)
	})

	it('ignores a line inside a fenced block', () => {
		expect(
			defect_escape.reason(`${BODY_HEAD}\`\`\`\n- Escape reason: quoted\n\`\`\`\n`),
		).toBeUndefined()
	})

	it('names a body without the line', () => {
		expect(defect_escape.class_of(BODY_HEAD)).toBe(NO_LINE)
		expect(defect_escape.class_of(`${BODY_HEAD}- 検出漏れの理由:\n`)).toBe(NO_LINE)
	})
})

describe('defect:report escape classes', () => {
	it.each([
		['不明（調査で特定する）', UNKNOWN],
		['#9000 に未記載のため不明（引き継ぎ先で調べる）', UNKNOWN],
		['SonarQube のジョブは必須の検査ではなく気付かれなかった', CI_ONLY],
		['the job is not a required check', CI_ONLY],
		['テストは gh をモックしていて実際の応答を通さない', MOCKED],
		['the test stubs the clock', MOCKED],
		['test:related が拾わないファイルだった', SCOPED],
		["each lane's gate reads only its changed files", SCOPED],
		['レビューで差分の外の呼び出し元を見落とした', REVIEW],
		['the reviewer missed the caller', REVIEW],
		['終わった後に残らないことを検査していない', NO_TEST],
		['no test covers the resumed path', NO_TEST],
		['Stop フックは行の有無だけを見ていない', NO_TEST],
		['書いた時点では現れなかった', 'other'],
	])('sorts %s into %s', (text, name) => {
		expect(defect_escape.classify(text)).toBe(name)
	})

	it('lists every class once, the two without a reason last', () => {
		expect(new Set(defect_escape.CLASSES).size).toBe(defect_escape.CLASSES.length)
		expect(defect_escape.CLASSES.slice(-2)).toEqual(['other', NO_LINE])
	})
})
