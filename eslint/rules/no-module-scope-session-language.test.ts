import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { no_module_scope_session_language_rule } from './no-module-scope-session-language.js'

const ECMA_VERSION = 2024
const RULE_ID = 'local/no-module-scope-session-language'

const CONFIG: Linter.Config = {
	languageOptions: { ecmaVersion: ECMA_VERSION, sourceType: 'module' },
	plugins: {
		local: { rules: { 'no-module-scope-session-language': no_module_scope_session_language_rule } },
	},
	rules: { [RULE_ID]: 'error' },
}

function rule_messages(source: string): Array<Linter.LintMessage> {
	return new Linter().verify(source, CONFIG).filter((message) => message.ruleId === RULE_ID)
}

describe('no-module-scope-session-language', () => {
	it.each([
		["const HEADING = issue_body_keys.heading('background')\n"],
		["const PREFIX = issue_body_keys.prefix('size')\n"],
		["const LINE = `${issue_body_keys.line('kind', 'bug')}`\n"],
		["const HEADINGS = new Set([issue_body_keys.key('kind'), 'bug'])\n"],
		["const VALUES = { bug: issue_body_keys.value('bug') }\n"],
		['export const SIZE = issue_body_keys.size_value(1, 2)\n'],
		['const COLUMN = issue_body_keys.column()\n'],
	])('rejects a call at module scope: %s', (source) => {
		expect(rule_messages(source)).toHaveLength(1)
	})

	it.each([
		["function heading() {\n\treturn issue_body_keys.heading('background')\n}\n"],
		["const heading = () => issue_body_keys.heading('background')\n"],
		['function lines(names) {\n\treturn names.map((name) => issue_body_keys.prefix(name))\n}\n'],
	])('passes a call inside a function: %s', (source) => {
		expect(rule_messages(source)).toHaveLength(0)
	})

	it('passes a module-scope call to a language-free member', () => {
		expect(
			rule_messages("const VARIANTS = issue_body_keys.prefix_variants('size')\n"),
		).toHaveLength(0)
	})
})
