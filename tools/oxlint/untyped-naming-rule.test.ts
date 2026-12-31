import { untyped_naming_rule } from '#tools/oxlint/untyped-naming-rule'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'

const RULE_ID = 'kit/naming-convention'
const SNAKE_CASE_VARIABLES = { selector: 'variable', format: ['snake_case'] }

// ESLint's own parser gives a rule no type services either, as Oxlint does.
function messages_of(source: string): Array<string> {
	const messages = new Linter().verify(source, [
		{
			plugins: { kit: { rules: { 'naming-convention': untyped_naming_rule } } },
			rules: { [RULE_ID]: ['error', SNAKE_CASE_VARIABLES] },
		},
	])

	return messages.map((message) => message.message)
}

describe('untyped_naming_rule', () => {
	it('reports a name of another case without type services', () => {
		expect(messages_of('let camelName = 1')).toStrictEqual([
			expect.stringContaining('`camelName` must match'),
		])
	})

	it('passes a snake_case name', () => {
		expect(messages_of('let snake_name = 1')).toStrictEqual([])
	})
})
