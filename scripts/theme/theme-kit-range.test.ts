import { describe, expect, it } from 'vitest'
import { theme_kit_range } from './theme-kit-range'

const { kit_range } = theme_kit_range

describe('theme_kit_range.kit_range', () => {
	it('accepts the version’s minor and every later release', () => {
		expect(kit_range('3.14.2')).toBe('>=3.14.0')
	})

	it('falls back to 1.0 for a version it cannot read', () => {
		expect(kit_range('next')).toBe('>=1.0.0')
	})
})
