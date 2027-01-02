import { naming_convention_rules } from '#eslint/rules/naming-convention.js'
import { untyped_naming_rule } from '#tools/oxlint/untyped-naming-rule'
import { Linter } from 'eslint'
import { RuleTester } from 'oxlint/plugins-dev'
import { describe, expect, it } from 'vitest'

RuleTester.describe = describe
RuleTester.it = it

// The selectors kit's configuration sets, read by Oxlint's own parser and scope analysis.
const options = naming_convention_rules['@typescript-eslint/naming-convention'].slice(
	1,
) as NonNullable<RuleTester.ValidTestCase['options']>
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } })

function rejects(code: string, ...names: ReadonlyArray<string>): RuleTester.InvalidTestCase {
	return {
		code,
		options,
		errors: names.map((name) => new RegExp(`name \`${name}\` must match`, 'u')),
	}
}

function accepts(code: string): RuleTester.ValidTestCase {
	return { code, options }
}

// The rule is typed for ESLint, whose types Oxlint's own do not overlap; it runs under both.
const rule = untyped_naming_rule as unknown as Parameters<RuleTester['run']>[1]

tester.run('naming-convention', rule, {
	valid: [
		accepts('let _snake_case = 1'),
		accepts('const LIMIT = 1, local_name = 2'),
		accepts('export const LIMIT = 1, module_name = {}'),
		accepts('export const ssr = true, trailingSlash = "never"'),
		accepts('export function GET(): void {}'),
		accepts('function outer(_first: number, second_: number): void {}'),
		accepts('class GoodName<TItem> { _field = 1; good_method(): void {} }'),
		accepts('enum Kind { FIRST_ONE }'),
		accepts('interface Shape { snake_case: 1; camelCase: 2 }'),
		accepts('const headers = { "Content-Type": 1, "x-trace": 2, camelCase: 3, PascalCase: 4 }'),
		accepts('import defaultName, { type camelName } from "a"'),
		accepts('const { camelKey: renamed } = source'),
		accepts(
			'const shape = { ["computed-key"]: 1, mixed_Method() {}, get mixed_Getter() { return 1 } }',
		),
	],
	invalid: [
		rejects('let camelName = 1, UPPER = 2, trailing_ = 3', 'camelName', 'UPPER', 'trailing_'),
		rejects('const camelName = 1, __double = 2', 'camelName', '__double'),
		rejects('const camelName = 1; export { camelName }', 'camelName'),
		rejects('export const _LEADING = 1', '_LEADING'),
		rejects('const ssr_ = 1, trailingSlash = 2', 'ssr_', 'trailingSlash'),
		rejects(
			'const { camelKey, key: innerName, ...restNames } = source',
			'camelKey',
			'innerName',
			'restNames',
		),
		rejects('function camelName(): void {} function GET(): void {}', 'camelName', 'GET'),
		rejects(
			'const call = ({ keyName }, [itemName] = [], ...restNames) => 1',
			'keyName',
			'itemName',
			'restNames',
		),
		rejects('class badClass<tItem> {}', 'badClass', 'tItem'),
		rejects('type badAlias = 1; interface badShape {}', 'badAlias', 'badShape'),
		rejects('enum badKind { first, "quoted-one" }', 'badKind', 'first', 'quoted-one'),
		rejects(
			'class Name { badField = 1; #badPrivate = 1; "quoted-key" = 1 }',
			'badField',
			'badPrivate',
			'quoted-key',
		),
		rejects('class Name { badMethod(): void {} badArrow = () => 1 }', 'badMethod', 'badArrow'),
		rejects('interface Shape { UPPER: 1; "typed-key": 2 }', 'UPPER', 'typed-key'),
		rejects(
			'const headers = { mixed_Case: 1, "Other-Header": 2, 0: 3 }',
			'mixed_Case',
			'Other-Header',
			'0',
		),
	],
})

tester.run('naming-convention — a name whose declaration says its type', rule, {
	valid: [
		accepts('const is_ready: boolean = check(), has_more = a > b, should_go = !done'),
		accepts('export const IS_READY = true, LIMIT = 1, NAMES = ["a"] as const'),
		accepts('export const prerender = false'),
		accepts('export const settings = { limit: 1 }, limit_of = () => 1, limit_from = read()'),
		accepts('let size = 1n, pattern = /a/u, missing = null'),
		// Only a type checker can say what these hold.
		accepts('const ready = check(), copied = is_ready, member = state.is_ready, either = a || b'),
		accepts('const total: Total = 1, { open } = state, mixed: boolean | string = read()'),
		accepts('const keys: keyof Shape = read(), cast = true as Flag, sum = 1 + 1'),
	],
	invalid: [
		rejects('const ready: boolean = check(); let done: boolean | undefined', 'ready', 'done'),
		rejects('let ready = false, done = !ready', 'ready', 'done'),
		rejects(
			'const same = a === b, less = a < b, held = "a" in b, kind = a instanceof B',
			'same',
			'less',
			'held',
			'kind',
		),
		rejects('const both = a > 1 && !b, either = a ? true : b > 1', 'both', 'either'),
		rejects('const flag = true as const, other = a as boolean', 'flag', 'other'),
		rejects(
			'const literal: true | false = read(), checked = true satisfies A',
			'literal',
			'checked',
		),
		rejects('const is_Ready = true, _is_ready = true', 'is_Ready', '_is_ready'),
		rejects('export const is_ready = true', 'is_ready'),
		rejects('export const limit = 1, below = -1, word = `a`', 'limit', 'below', 'word'),
		rejects('const limit: number = read(); export { limit }', 'limit'),
		rejects(
			'export const names = ["a"], pairs: readonly string[] = read(), rows: ReadonlyArray<A> = read()',
			'names',
			'pairs',
			'rows',
		),
	],
})

describe('the options of the naming rule', () => {
	it.each([
		['a selector', { selector: 'accessor', format: ['snake_case'] }],
		['a modifier', { selector: 'variable', modifiers: ['unused'], format: ['snake_case'] }],
		['a type', { selector: 'variable', types: ['function'], format: ['snake_case'] }],
		['an option', { selector: 'variable', suffix: ['_at'], format: ['snake_case'] }],
	])('refuses %s it does not read, instead of ignoring it', (_label, option) => {
		const config: Linter.Config = {
			plugins: { kit: { rules: { naming: untyped_naming_rule } } },
			rules: { 'kit/naming': ['error', option] },
		}

		expect(() => new Linter().verify('', [config])).toThrow('kit/naming')
	})
})
