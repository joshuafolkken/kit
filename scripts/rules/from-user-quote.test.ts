import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { hook_context_fixture } from '#tools/hooks/hook-context-fixture'
import { temporary_directory } from '#tools/test/temporary-directory'
import { describe, expect, it } from 'vitest'
import { delivered_rules } from './delivered-rules'
import { from_user_quote } from './from-user-quote'

// joshuafolkken/kit#9845: an `issue:comment --from-user` relayed a paraphrase, not the person's words.

const make_directory = temporary_directory('suite')
const WORK_DIRECTORY = make_directory('from-user-quote-')
const INTERACTIVE = hook_context_fixture.of(WORK_DIRECTORY, {})
const TIMESTAMP = '2026-12-16T00:00:00.000Z'
const PERSON_WORDS = 'エージェント指示に記録しておいて'
const RELAY = 'pnpm josh issue:comment 12 --body-file b.md --from-user'

function bash_call(command: string): { name: string; input: { command: string } } {
	return { name: 'Bash', input: { command } }
}

function prompt_line(content: string): string {
	return JSON.stringify({ type: 'user', timestamp: TIMESTAMP, message: { role: 'user', content } })
}

function body_file(body: string): string {
	const file = path.join(WORK_DIRECTORY, `${randomUUID()}.md`)

	writeFileSync(file, body)

	return file
}

const RUN = { transcript: '', now_ms: 0, context: INTERACTIVE }

function is_quoted(command: string, prompts: ReadonlyArray<string> = [PERSON_WORDS]): boolean {
	const tail = prompts.map((prompt) => prompt_line(prompt)).join('\n')

	return from_user_quote.ROW.already_satisfied?.(tail, bash_call(command), RUN) ?? false
}

describe('from_user_quote.ROW.is_trigger', () => {
	it('fires on an interactive issue:comment --from-user', () => {
		expect(from_user_quote.ROW.is_trigger(bash_call(RELAY), INTERACTIVE)).toBe(true)
	})

	it.each([
		['a comment without --from-user', 'pnpm josh issue:comment 12 --body-file b.md'],
		['a quoted mention', 'echo "pnpm josh issue:comment 12 --from-user"'],
	])('stays silent on %s', (_name, command) => {
		expect(from_user_quote.ROW.is_trigger(bash_call(command), INTERACTIVE)).toBe(false)
	})

	it('stays silent in a lane child', () => {
		const context = hook_context_fixture.of(WORK_DIRECTORY, lane_child_marker.env_for('12'))

		expect(from_user_quote.ROW.is_trigger(bash_call(RELAY), context)).toBe(false)
	})
})

describe('from_user_quote.ROW.already_satisfied', () => {
	it.each([
		['a 「」 quote', `利用者の指示: 「${PERSON_WORDS}」`],
		['a > line', `利用者の指示:\n\n> ${PERSON_WORDS}\n\n補足です。`],
		['a part of the prompt', '利用者の指示: 「エージェント指示に記録」'],
	])('stands down on a body file with %s', (_name, body) => {
		expect(is_quoted(`pnpm josh issue:comment 12 --body-file ${body_file(body)} --from-user`)).toBe(
			true,
		)
	})

	it('stands down on an inline --body quoting the person', () => {
		expect(is_quoted(`pnpm josh issue:comment 12 --body '「${PERSON_WORDS}」' --from-user`)).toBe(
			true,
		)
	})

	it.each([
		['a paraphrase', '利用者はエージェント指示への記録を求めた'],
		['a quote the person never wrote', '利用者の指示: 「起票して」'],
		['only quotes shorter than three characters', '利用者の指示: 「に」 『記録』'],
	])('holds on %s', (_name, body) => {
		expect(is_quoted(`pnpm josh issue:comment 12 --body-file ${body_file(body)} --from-user`)).toBe(
			false,
		)
	})

	it('passes a body file it cannot read', () => {
		expect(is_quoted('pnpm josh issue:comment 12 --body-file missing.md --from-user')).toBe(true)
	})

	it('passes a call that names no body', () => {
		expect(is_quoted('pnpm josh issue:comment 12 --from-user', [])).toBe(true)
	})
})

// joshuafolkken/kit#10011: `issue:comment` expands an inline `\n` before posting, so a `> ` line
// written after one starts a line of the posted body.
describe('from_user_quote.ROW.already_satisfied on escaped newlines', () => {
	it.each([
		['a > line before an escaped newline', String.raw`"> ${PERSON_WORDS}\n\n補足です。"`],
		[
			'a > line after an escaped newline',
			String.raw`'利用者の指示:\n\n> ${PERSON_WORDS}\n\n補足です。'`,
		],
		['a 「」 quote beside an escaped newline', String.raw`"「${PERSON_WORDS}」\n\n補足です。"`],
	])('stands down on an inline --body with %s', (_name, body) => {
		expect(is_quoted(`pnpm josh issue:comment 12 --from-user --body ${body}`)).toBe(true)
	})

	it('does not expand an escaped newline in a body file', () => {
		const body = String.raw`> ${PERSON_WORDS}\n\n補足です。`

		expect(is_quoted(`pnpm josh issue:comment 12 --body-file ${body_file(body)} --from-user`)).toBe(
			false,
		)
	})
})

describe('from_user_quote.quoted_spans', () => {
	it('reads every quote form', () => {
		const body = '「a」 『b』 “c” "d"\n> e'

		expect(from_user_quote.quoted_spans(body)).toStrictEqual(['a', 'b', 'c', 'd', 'e'])
	})
})

describe('delivered_rules', () => {
	it('carries the from-user-quote row', () => {
		const ids = delivered_rules.DELIVERED_RULES.map((rule) => rule.id)

		expect(ids).toContain(from_user_quote.ROW.id)
	})
})
