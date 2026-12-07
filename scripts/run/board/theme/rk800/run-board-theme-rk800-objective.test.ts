import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_objective } from './run-board-theme-rk800-objective'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's objective menu, the first thing a ROW's panel shows: how far through its stay it
// is, each part's fade, its rise and its leaving, and the heading with an item for each clue.

const { MENU, is_standing, objective, opacity, origin, stay_share } =
	run_board_theme_rk800_objective
const { stage_of } = run_board_theme_rk800_parts
const { scrub_of } = run_board_theme_rk800_scrub
const { draw_at, panel_text } = run_board_theme_rk800_fixture
// The demo's ROW starts typing on tick 10: 131 letters, so its menu comes in nine ticks on and its
// investigation starts thirty-nine ticks on.
const START = 10
const LETTERS = 131
const FROM = 9
const LEAD = 39
const RISEN = START + 30
const PRECISION = 6

describe('run_board_theme_rk800_objective.stay_share', () => {
	it('runs from the view’s first tick to the investigation’s start', () => {
		const ages = [FROM, (FROM + LEAD) / 2, LEAD]

		expect(ages.map((age) => stay_share(age, LETTERS))).toStrictEqual([0, 0.5, 1])
	})
})

describe('run_board_theme_rk800_objective.opacity', () => {
	it('fades a part in from its own moment and out with the whole menu', () => {
		const out_half = (MENU.out_from + 1) / 2
		const shares = [MENU.band_from, MENU.full, MENU.out_from, out_half, 1]
		const shown = shares.map((share) => opacity(share, MENU.band_from))

		expect(shown[0]).toBe(0)
		expect(shown.slice(1, 3)).toStrictEqual([1, 1])
		expect(shown[3]).toBeCloseTo(0.5, PRECISION)
		expect(shown[4]).toBe(0)
	})

	it('brings the first item in after the others', () => {
		expect(opacity(MENU.first_from, MENU.items_from)).toBeGreaterThan(0)
		expect(opacity(MENU.first_from, MENU.first_from)).toBe(0)
	})
})

describe('run_board_theme_rk800_objective.origin', () => {
	it('stands still, rises two rows with the camera, then leaves to the upper right', () => {
		const stage = stage_of(draw_at('r', START))
		const rest = stage.bottom - MENU.up
		const spots = [0, MENU.rise_from, MENU.out_from, 1].map((share) => origin(stage, share))

		expect(spots).toStrictEqual([
			{ x: MENU.x, y: rest },
			{ x: MENU.x, y: rest },
			{ x: MENU.x, y: rest - MENU.rows },
			{ x: MENU.x + MENU.rows, y: rest - MENU.rows * 2 },
		])
	})
})

describe('run_board_theme_rk800_objective.is_standing', () => {
	it('stands until the investigation starts, and in a ROW alone', () => {
		expect([
			is_standing(draw_at('r', START + LEAD - 1)),
			is_standing(draw_at('r', START + LEAD)),
			is_standing(draw_at('i', START + 1)),
		]).toStrictEqual([true, false, false])
	})
})

describe('run_board_theme_rk800_objective.objective', () => {
	it('heads the menu with the new lane and lists an item for each of its clues', () => {
		const draw = draw_at('r', RISEN)
		const stage = stage_of(draw)

		run_board_theme_draw.clear_pane(stage.pane)
		objective(draw, stage, scrub_of(draw).cards)

		expect(panel_text(draw.grid, 1)).toContain('[║ INVESTIGATE THE NEW LANE ║]')
		expect(panel_text(draw.grid, 2)).toContain('▌ANALYZE #8826')
		expect(panel_text(draw.grid, 3)).toContain(' ANALYZE BD ⌟')
		expect(panel_text(draw.grid, 4)).toMatch(/ ANALYZE Add a cell back buffer .* ⌟/u)
	})
})
