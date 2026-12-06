import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_data } from './run-board-theme-skynet-data'

// joshuafolkken/kit#8917: the TERMINATOR theme's tables keep the demo's rows, columns and paths.

const { CURSOR_PATH, DATA_LABELS, IDENT, LISTING, MNEMONICS, MODES, MODE_DONE, RESPONSES } =
	run_board_theme_skynet_data
const { theme_colors } = run_board_theme_skynet_data
// The ROW's confirmation slot, and the longest response the NOTICE list draws.
const IDENT_SLOT = 14
const RESPONSE_SLOT = 22

describe('run_board_theme_skynet_data — the films’ texts', () => {
	it('lists the 1984 film’s sixteen mnemonics, the demo’s twelve first', () => {
		expect(MNEMONICS).toHaveLength(16)
		expect(MNEMONICS.slice(-4)).toStrictEqual(['LDY', 'DEY', 'BPL', 'EOR'])
	})

	it('reads the film’s labels, modes and assessment', () => {
		expect(DATA_LABELS).toStrictEqual(['RNGE', 'TSPD', 'HPWR', 'SIZE', 'CODE'])
		expect(MODES).toStrictEqual(['SCAN MODE', 'ASSESSING', 'TRACKING', 'MATCH MODE'])
		expect(MODE_DONE).toBe('COMPLETE')
	})

	it('fits the swapped texts in their slots', () => {
		expect(IDENT).toHaveLength(IDENT_SLOT)
		expect(Math.max(...RESPONSES.map((line) => line.length))).toBeLessThanOrEqual(RESPONSE_SLOT)
		expect(RESPONSES).toHaveLength(5)
		expect(RESPONSES.at(-1)).toBe('ASK THE HUMAN')
	})
})

describe('run_board_theme_skynet_data', () => {
	it('walks the response cursor down the list and back up', () => {
		expect(CURSOR_PATH).toStrictEqual([0, 1, 2, 3, 4, 3, 2, 1])
	})

	it('lays the listings on the demo rows and columns', () => {
		expect(LISTING.rows).toStrictEqual([7, 8, 9, 10, 11])
		expect(LISTING.area_rows).toStrictEqual([4, 5, 6, 7, 8, 9, 10, 11])
		expect(LISTING.threat_rows).toStrictEqual([5, 6, 7, 8, 9, 10, 11])
		expect(LISTING.head_rows).toStrictEqual([0, 1, 2])
		expect(LISTING.race_columns).toStrictEqual([40, 65, 90])
		expect(LISTING.side_columns).toStrictEqual([2, 86])
	})

	it('paints the body pale pink over red rules', () => {
		expect(theme_colors).toMatchObject({ body: '255;215;205', rule: '210;70;70' })
	})
})
