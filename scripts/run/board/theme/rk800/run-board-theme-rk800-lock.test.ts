import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_lock } from './run-board-theme-rk800-lock'
import { run_board_theme_rk800_parts } from './run-board-theme-rk800-parts'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'
import { run_board_theme_rk800_tables } from './run-board-theme-rk800-tables'

// The rk800 theme's padlock on the panel's reconstruction page: drawn a stroke at a time while the
// head rewinds, shut until the lane has typed, then its shackle swung clear and the square beside it.

const { ART, padlock, spot_of, strokes_of } = run_board_theme_rk800_lock
const { stage_of } = run_board_theme_rk800_parts
const { scrub_of } = run_board_theme_rk800_scrub
const { LOCK } = run_board_theme_rk800_tables
const { draw_at, panel_text } = run_board_theme_rk800_fixture
// The demo's ROW: its head rewinding, and the tick its lane has typed on.
const REWINDING = 120
const TYPED = 140
const PANEL_ROWS = 7
// The rows at the panel's foot left to the last clue's card.
const KEPT = 1
// Shares of the typing inside each quarter of the rewind, 0.75 to 0.83.
const QUARTERS = [0.76, 0.78, 0.8, 0.82]

// The panel's text with the padlock alone on it at `tick` of the demo's ROW.
function locked_at(tick: number): string {
	const draw = draw_at('r', tick)
	const stage = stage_of(draw)

	run_board_theme_draw.clear_pane(stage.pane)
	padlock(stage, scrub_of(draw), KEPT)

	return Array.from({ length: PANEL_ROWS }, (_, y) => panel_text(draw.grid, y)).join('\n')
}

describe('run_board_theme_rk800_lock.strokes_of', () => {
	it('draws one more stroke at each quarter of the rewind, all three once typed', () => {
		const scrub = scrub_of(draw_at('r', REWINDING))
		const rewinding = QUARTERS.map((share) => strokes_of({ ...scrub, is_done: false, share }))

		expect(rewinding).toStrictEqual([0, 1, 2, 3])
		expect(strokes_of({ ...scrub, is_done: true, share: 1 })).toBe(3)
	})
})

describe('run_board_theme_rk800_lock.spot_of', () => {
	it('stands the padlock on the panel’s third row, none where the panel has no room', () => {
		const stage = stage_of(draw_at('r', REWINDING))

		expect(spot_of(stage, KEPT)?.y).toBe(2)
		expect(spot_of({ ...stage, bottom: 4 }, 0)).toBeUndefined()
		expect(spot_of({ ...stage, right: ART.shackle.length }, 0)).toBeUndefined()
	})
})

describe('run_board_theme_rk800_lock.padlock', () => {
	it('stands shut, keyhole and all, on the tick the lane has typed', () => {
		const text = locked_at(TYPED)

		expect(text).toContain(ART.shackle.trim())
		expect(text).toContain(ART.body[0])
		expect(text).toContain(ART.keyhole)
		expect(text).not.toContain(ART.opened)
	})

	it('swings its shackle clear as the padlock’s sound plays', () => {
		const text = locked_at(TYPED + LOCK.open)

		expect(text).toContain(ART.opened)
		expect(text).not.toContain(ART.body[0])
		expect(text).not.toContain(ART.square)
	})

	it('stands the square beside it once the swing is over', () => {
		expect(locked_at(TYPED + LOCK.open + LOCK.swing)).toContain(ART.square)
	})
})
