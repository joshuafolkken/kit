import { describe, expect, it } from 'vitest'
import { no_filing_declared } from './no-filing-declared'

// The declaration phrase shared by the recording hook and the filing guard (joshuafolkken/kit#9076,
// joshuafolkken/kit#9382).

const DECLARING = 'このセッションは起票せずに進めて'

describe('no_filing_declared.is_declared', () => {
	it.each([DECLARING, 'このセッションでは起票しない', 'このセッションでは起票しない。'])(
		'reads a declaration in %s',
		(words) => {
			expect(no_filing_declared.is_declared(words)).toBe(true)
		},
	)

	it.each(['このセッションでは起票しない方がいい？', '起票せずに直して', 'このセッションの起票'])(
		'reads none in %s',
		(words) => {
			expect(no_filing_declared.is_declared(words)).toBe(false)
		},
	)
})

describe('no_filing_declared.without_declared', () => {
	it('removes the declaring phrase', () => {
		expect(no_filing_declared.without_declared(DECLARING)).toBe(' 進めて')
	})

	it('leaves words that declare nothing unchanged', () => {
		expect(no_filing_declared.without_declared('起票して')).toBe('起票して')
	})
})
