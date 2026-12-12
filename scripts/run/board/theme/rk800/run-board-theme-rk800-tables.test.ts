import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// joshuafolkken/kit#9096: the rk800 theme's later tables — the order their timings depend on.

const { STAMP } = run_board_theme_rk800_data
const { LED, LOCK, NOTE, RESULTS } = run_board_theme_rk800_tables
const NUMBER_COUNT = Object.keys(RESULTS.captions).length

describe('run_board_theme_rk800_tables.RESULTS', () => {
	it('closes the light bars before the title fades in', () => {
		expect(RESULTS.bars_from + RESULTS.bars_spread).toBeLessThanOrEqual(RESULTS.title_from)
	})

	it('shows every number before the bars go dark', () => {
		const last_shown = RESULTS.first_from + RESULTS.step * (NUMBER_COUNT - 1) + RESULTS.fade

		expect(last_shown).toBeLessThanOrEqual(RESULTS.shut_from)
	})

	it('types the status line after the title', () => {
		expect(RESULTS.status_from).toBeGreaterThan(RESULTS.title_from)
	})
})

describe('run_board_theme_rk800_tables.LOCK', () => {
	it('stands the padlock open before a ROW’s tail ends', () => {
		expect(LOCK.open + LOCK.swing).toBeLessThan(STAMP.tail)
	})
})

describe('run_board_theme_rk800_tables.LED', () => {
	it('takes the idle LED further to the night than the info one', () => {
		expect(LED.idle).toBeGreaterThan(LED.info)
	})
})

describe('run_board_theme_rk800_tables.NOTE', () => {
	it('starts the falling notice inside its own run', () => {
		expect(NOTE.fall_lead).toBeLessThan(NOTE.fade + NOTE.hold + NOTE.fade)
	})
})
