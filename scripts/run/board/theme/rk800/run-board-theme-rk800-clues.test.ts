import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_clues } from './run-board-theme-rk800-clues'

const { ESC } = run_board_control_characters

// The rk800 theme's ROW table: the new lane's clues read from the row's own words, and the moments
// of the investigation in shares of the lane's typing.

const { CLUE_LAND, MOMENTS, STRETCHES, clue_times, fields_of, is_title, lane_card, lead_ticks } =
	run_board_theme_rk800_clues
const ROW = 'IP  1.2h 8917 P1 ** Fix the board'
const PRECISION = 6

describe('run_board_theme_rk800_clues.fields_of', () => {
	it('reads the lane’s number, its state and its title, in that order', () => {
		expect(fields_of(ROW)).toStrictEqual([
			{ title: '#8917', line: 'NEW LANE' },
			{ title: 'IP', line: 'STATE' },
			{ title: 'Fix the board', line: '' },
		])
	})

	it('cuts the title after the number itself where an earlier column shows its digits', () => {
		const rows = [
			'IP  3.5h 3 P1 Fix',
			'RV  3′31″ 31 P2 ** Trim the 31 rows',
			'BD  0.5 5 Bump to 5.0',
		]

		expect(rows.map((row) => fields_of(row).at(-1))).toStrictEqual([
			{ title: 'Fix', line: '' },
			{ title: 'Trim the 31 rows', line: '' },
			{ title: 'Bump to 5.0', line: '' },
		])
	})

	it('cuts the title after the number where its digits show nowhere before it', () => {
		expect(fields_of('IP  1.2h 3 P1 Fix').at(-1)).toStrictEqual({ title: 'Fix', line: '' })
		expect(fields_of('SH  3 Fix 3 things').at(-1)).toStrictEqual({
			title: 'Fix 3 things',
			line: '',
		})
	})

	it('reads the words alone, their colours left out', () => {
		expect(fields_of(`${ESC}[33mIP${ESC}[0m 8917 Fix`)).toStrictEqual(fields_of('IP 8917 Fix'))
	})

	it('leaves out what the row tells nothing for', () => {
		expect(fields_of('waiting for 3.5h')).toStrictEqual([])
		expect(fields_of('8917 BG Fix').map(({ title }) => title)).toStrictEqual(['#8917', 'Fix'])
	})
})

describe('run_board_theme_rk800_clues.lane_card', () => {
	it('finds the clue that carries the lane’s number, none where the row gives none', () => {
		expect(lane_card(fields_of(ROW))?.title).toBe('#8917')
		expect(lane_card(fields_of('IP waiting'))).toBeUndefined()
	})
})

describe('run_board_theme_rk800_clues.is_title', () => {
	it('holds for the card with no line under its heading alone', () => {
		expect(fields_of(ROW).map((card) => is_title(card))).toStrictEqual([false, false, true])
	})
})

describe('run_board_theme_rk800_clues.lead_ticks', () => {
	it('keeps the menu a share of a lane’s letters, between its least and its full stay', () => {
		expect([10, 100, 400].map((letters) => lead_ticks(letters))).toStrictEqual([21, 30, 42])
	})
})

describe('run_board_theme_rk800_clues.clue_times', () => {
	it('reads the clues evenly, the last ahead of the head’s arrival', () => {
		const times = clue_times(3)

		expect(times).toHaveLength(3)
		expect(times[0]).toBeCloseTo(0.15, PRECISION)
		expect(times[2]).toBeCloseTo(0.45, PRECISION)
		expect(times[2]).toBeLessThan(MOMENTS.analysed)
		expect(clue_times(0)).toStrictEqual([])
	})
})

describe('run_board_theme_rk800_clues tables', () => {
	it('orders the moments inside the typing', () => {
		const moments = [0, MOMENTS.analysed, MOMENTS.first, MOMENTS.back, 1]

		expect(moments).toStrictEqual(moments.toSorted((left, right) => left - right))
		expect(new Set(moments).size).toBe(moments.length)
	})

	it('lays the first stretch at the track’s end and the second at its start', () => {
		const [first, second] = STRETCHES

		expect(first.until).toBe(1)
		expect(second.until).toBeLessThan(first.from)
		expect(CLUE_LAND).toBeGreaterThan(0)
		expect(CLUE_LAND).toBeLessThan(1)
	})
})
