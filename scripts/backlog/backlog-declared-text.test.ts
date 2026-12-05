import { describe, expect, it } from 'vitest'
import { backlog_declared_text } from './backlog-declared-text'
import { backlog_overlap } from './backlog-overlap'

// joshuafolkken/kit#9424: a path cited in an Issue's descriptive sections is a reference, not a file
// the lane edits.

const KEPT_BACKGROUND = 'kept-background'
const KEPT_CRITERIA = 'kept-criteria'
const REFERENCE = 'prompts/performance.md'

// The shape of joshuafolkken/kit#9420's body: #9418, which planned `prompts/performance.md`, yielded to
// #9420 for a path #9420 cited only as the rule's source and never edited.
const REPRODUCED_BODY = [
	'## 背景',
	'- 原因: `scripts/gh/git-gh-retry.ts:63-96` の `is_final_spawn`',
	'## 現象',
	'- 盤面の文の出どころ: `scripts/run/wake/run-wake-cli.ts:261`',
	'## 期待結果',
	`- 同じ失敗が続くあいだ、起こしの記録の量に上限がある（\`${REFERENCE}\`）。`,
	'## 受け入れ条件',
	'- [ ] `scripts/lane/lane-offline.ts` のテストが通る',
	'## 再現',
	'```',
	'see `scripts/run/detached-launch.ts`',
	'```',
].join('\n')

const SECTIONED_BODY = [
	'## 背景',
	KEPT_BACKGROUND,
	'## 現象',
	'dropped-observed',
	'## 期待結果',
	'dropped-expected',
	'## 受け入れ条件',
	KEPT_CRITERIA,
	'## 再現',
	'dropped-reproduction',
].join('\n')

describe('backlog_declared_text.editing_text', () => {
	it('empties each descriptive section up to the next heading and keeps the rest', () => {
		const text = backlog_declared_text.editing_text(SECTIONED_BODY)

		expect(text).toContain(KEPT_BACKGROUND)
		expect(text).toContain(KEPT_CRITERIA)
		expect(text).not.toMatch(/dropped/u)
	})

	it('does not end a section at a heading inside a code fence', () => {
		const body = [
			'## 再現',
			'```',
			'## not a heading',
			'dropped-log',
			'```',
			'## 概要',
			'kept',
		].join('\n')
		const text = backlog_declared_text.editing_text(body)

		expect(text).not.toMatch(/dropped-log/u)
		expect(text).toContain('kept')
	})

	it('returns a body with no descriptive section unchanged', () => {
		const body = '## やること\n- `scripts/a/b.ts`'

		expect(backlog_declared_text.editing_text(body)).toBe(body)
	})
})

describe('backlog_overlap.declared_paths — references in descriptive sections', () => {
	it('leaves out a path cited only in the observed, expected or reproduction section', () => {
		const declared = backlog_overlap.declared_paths(REPRODUCED_BODY)

		expect(declared.has(REFERENCE)).toBe(false)
		expect(declared.has('scripts/run/wake/run-wake-cli.ts')).toBe(false)
		expect(declared.has('scripts/run/detached-launch.ts')).toBe(false)
	})

	it('still declares a path named in the other sections', () => {
		expect(backlog_overlap.declared_paths(REPRODUCED_BODY)).toStrictEqual(
			new Set(['scripts/gh/git-gh-retry.ts', 'scripts/lane/lane-offline.ts']),
		)
	})
})
