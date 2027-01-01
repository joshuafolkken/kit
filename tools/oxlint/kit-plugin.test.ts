import kit_plugin from '#tools/oxlint/kit-plugin'
import { rule_names } from '#tools/oxlint/rule-names'
import { untyped_naming_rule } from '#tools/oxlint/untyped-naming-rule'
import { describe, expect, it } from 'vitest'

describe('kit_plugin', () => {
	it('carries every rule the configuration turns on under its name', () => {
		const carried = Object.keys(kit_plugin.rules).map((rule) => `${kit_plugin.meta.name}/${rule}`)

		expect(carried).toStrictEqual(expect.arrayContaining(rule_names.KIT_OWN))
	})

	it('answers naming-convention with the rule that reads no types', () => {
		expect(kit_plugin.rules['naming-convention']).toBe(untyped_naming_rule)
	})
})
