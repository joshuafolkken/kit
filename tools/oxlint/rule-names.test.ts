import { rule_names } from '#tools/oxlint/rule-names'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

// `TYPE_CHECKED` is switched off for tests and JavaScript as one list, so a typed rule filed under the
// other list would run where no types are read. typescript-eslint's own metadata decides which it is.

const PREFIX = 'typescript/'
const typed_schema = z.object({ requiresTypeChecking: z.boolean().optional() })
const rule_schema = z.object({ meta: z.object({ docs: typed_schema.optional() }) })
const plugin_schema = z.object({ rules: z.record(z.string(), rule_schema) })
const upstream = plugin_schema.parse(tseslint.plugin).rules

function reads_types(name: string): boolean {
	return upstream[name.slice(PREFIX.length)]?.meta.docs?.requiresTypeChecking === true
}

describe('rule_names', () => {
	it('files under TYPE_CHECKED only the rules typescript-eslint reads types for', () => {
		expect(rule_names.TYPE_CHECKED.filter((name) => !reads_types(name))).toStrictEqual([])
	})

	it('keeps every rule that reads types out of TYPESCRIPT_PRESET', () => {
		const typed = rule_names.TYPESCRIPT_PRESET.filter(
			(name) => name.startsWith(PREFIX) && reads_types(name),
		)

		expect(typed).toStrictEqual([])
	})

	it('names each rule once', () => {
		const names = Object.values(rule_names).flat()

		expect(names).toHaveLength(new Set(names).size)
	})
})
