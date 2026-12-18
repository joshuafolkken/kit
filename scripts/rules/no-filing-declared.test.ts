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

// Each English whole-line form, so dropping one from `DECLARED` fails here.
const ENGLISH_DECLARATIONS = [
	'this session: no filing',
	'no filing in this session',
	'no filing for this session.',
	'do not file in this session',
	"don't file in this session",
	'Don’t file in this session!',
]

describe('no_filing_declared — the English whole-line declaration', () => {
	it.each(ENGLISH_DECLARATIONS)('reads the English declaration %s', (words) => {
		expect(no_filing_declared.is_declared(words)).toBe(true)
	})

	it.each(ENGLISH_DECLARATIONS)('removes the declaring line %s', (words) => {
		expect(no_filing_declared.without_declared(words)).toBe(' ')
	})

	it.each(['please do not file in this session yet', 'no filing in this session?'])(
		'reads none in the sentence %s',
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
