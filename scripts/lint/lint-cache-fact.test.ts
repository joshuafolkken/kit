import { describe, expect, it } from 'vitest'
import { lint_cache_fact } from './lint-cache-fact'
import { lint_timing } from './lint-timing'

const TOTAL = 40
const UNTYPED_FACT = 'untyped eslint 3.0s'

// The output of a gate lint that ended with the line for this cache state.
function output_of(
	is_cached: boolean,
	dropped?: number,
	total = TOTAL,
	later_facts: ReadonlyArray<string> = [],
): string {
	const drop = dropped === undefined ? undefined : { dropped, total }
	const facts = [lint_cache_fact.describe(is_cached, drop), ...later_facts]
	const timing = { label: 'lint', prettier_ms: 1, linter: 'eslint', linter_ms: 1 } as const
	const line = lint_timing.line({ ...timing, facts })

	return `All matched files use Prettier code style!\n${line}`
}

// joshuafolkken/kit#9243: the gate reads back the fact the lint printed.
describe('lint_cache_fact.is_cold', () => {
	it('is cold where the cache was absent', () => {
		expect(lint_cache_fact.is_cold(output_of(false))).toBe(true)
	})

	it('is cold where at least half the entries were dropped', () => {
		expect(lint_cache_fact.is_cold(output_of(true, TOTAL / 2))).toBe(true)
	})

	it.each([
		output_of(false, undefined, TOTAL, [UNTYPED_FACT]),
		output_of(true, TOTAL, TOTAL, [UNTYPED_FACT]),
	])('is cold where the untyped pass is named after the cache fact', (output) => {
		expect(lint_cache_fact.is_cold(output)).toBe(true)
	})

	it('is warm where fewer than half the entries were dropped', () => {
		expect(lint_cache_fact.is_cold(output_of(true, TOTAL / 2 - 1))).toBe(false)
	})

	it('is cold where the guard discarded a cache it could not read', () => {
		expect(lint_cache_fact.is_cold(output_of(true, 0, 0))).toBe(true)
	})

	it('is warm where the cache was present and nothing counted a drop', () => {
		expect(lint_cache_fact.is_cold(output_of(true))).toBe(false)
	})

	it('is not known cold where the output holds no timing line', () => {
		expect(lint_cache_fact.is_cold('cache absent\n')).toBe(false)
	})
})
