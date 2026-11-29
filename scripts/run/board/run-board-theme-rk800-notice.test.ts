import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_notice } from './run-board-theme-rk800-notice'

// joshuafolkken/kit#9096: the rk800 theme's NOTICE tables — how they line up with the wall's.

const { ACTS, CRACKS, OBJECTIVE, ODDS, ORDER } = run_board_theme_rk800_notice
const { WALL } = run_board_theme_rk800_data

describe('run_board_theme_rk800_notice.CRACKS', () => {
	it('starts the cracks after the wall’s last hit, in ticks of its build', () => {
		expect(CRACKS.from).toBe(ACTS.cracks - WALL.from)
		expect(CRACKS.from).toBeGreaterThan(Math.max(...WALL.hits))
	})
})

describe('run_board_theme_rk800_notice.ORDER', () => {
	it('stands its two words apart inside the width cleared for them', () => {
		expect(ORDER.word.length).toBeLessThan(ORDER.tail_x)
		expect(ORDER.tail_x + ORDER.tail.length).toBeLessThanOrEqual(ORDER.clear_w)
	})
})

describe('run_board_theme_rk800_notice.OBJECTIVE', () => {
	it('stamps both lines whole before the objective leaves', () => {
		const letters = OBJECTIVE.bold_after + OBJECTIVE.bold.length
		const typed_by = OBJECTIVE.from + Math.ceil(letters / OBJECTIVE.pace)

		expect(typed_by).toBeLessThan(OBJECTIVE.until)
	})
})

describe('run_board_theme_rk800_notice.ODDS', () => {
	it('falls below where it rises back to, which is under its start', () => {
		expect(ODDS.low).toBeLessThan(ODDS.rise)
		expect(ODDS.rise).toBeLessThanOrEqual(ODDS.start)
	})
})
