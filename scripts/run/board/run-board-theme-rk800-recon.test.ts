import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_recon } from './run-board-theme-rk800-recon'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's panel through a ROW: the objective's menu, the clue analysis clue by clue, the
// RECONSTRUCT prompt once every clue is read, then the reconstruction's page.

const { clue_share, is_replaying, panel } = run_board_theme_rk800_recon
const { scrub_of } = run_board_theme_rk800_scrub
const { draw_at, panel_text } = run_board_theme_rk800_fixture
// The demo's ROW from tick 10: the menu standing, its first clue under analysis (early and late),
// every clue read, and the reconstruction once the first clue is confirmed.
const MENU = 40
const ANALYSING_EARLY = 52
const ANALYSING = 60
const PROMPTING = 100
const REPLAYING = 130
const PANEL_ROWS = 7

// The panel's text at `tick` of the demo's ROW.
function panel_at(tick: number): string {
	const draw = draw_at('r', tick)

	panel(draw, scrub_of(draw))

	return Array.from({ length: PANEL_ROWS }, (_, y) => panel_text(draw.grid, y)).join('\n')
}

describe('run_board_theme_rk800_recon.clue_share', () => {
	it('runs through a clue’s time from the clue before it to its own reading', () => {
		const [early, late] = [ANALYSING_EARLY, ANALYSING].map((tick) =>
			clue_share(scrub_of(draw_at('r', tick))),
		)

		expect(early).toBeGreaterThan(0)
		expect(late).toBeGreaterThan(early ?? 1)
		expect(late).toBeLessThan(1)
	})
})

describe('run_board_theme_rk800_recon.is_replaying', () => {
	it('reaches the reconstruction once its first clue is confirmed', () => {
		const reached = [PROMPTING, REPLAYING].map((tick) => {
			const scrub = scrub_of(draw_at('r', tick))

			return is_replaying(scrub, scrub.cards.length)
		})

		expect(reached).toStrictEqual([false, true])
	})
})

describe('run_board_theme_rk800_recon.panel', () => {
	it('shows the objective’s menu first', () => {
		expect(panel_at(MENU)).toContain('[║ INVESTIGATE THE NEW LANE ║]')
	})

	it('analyses a clue: the plate, the gauge collecting and the tally of the clues read', () => {
		const text = panel_at(ANALYSING)

		expect(text).toContain('⌜ ANALYZE ⌟')
		expect(text).toContain('HOLD ▽ TO INSPECT')
		expect(text).toContain('COLLECTING DATA')
		expect(text).toContain('▪ 0/3 CHANGES TO INSPECT')
	})

	it('stands every clue’s card and types the RECONSTRUCT prompt once all are read', () => {
		const text = panel_at(PROMPTING)

		expect(text).toContain('△ #8826 NEW LANE')
		expect(text).toContain('△ BD STATE')
		expect(text).toContain('PROCESSING DATA')
		expect(text).toContain('▪ 3/3 CHANGES TO INSPECT')
		expect(text).toMatch(/□ {2}RECONS/u)
	})

	it('turns to the reconstruction: the tutorial, the padlock and the last clue’s card', () => {
		const text = panel_at(REPLAYING)

		expect(text).toContain('RECONSTRUCT')
		expect(text).toContain('REWIND TO SEARCH')
		expect(text).toContain('┌┴───┴┐')
		expect(text).toContain('△ Add a cell back buffer')
		expect(text).not.toContain('CHANGES TO INSPECT')
	})
})
