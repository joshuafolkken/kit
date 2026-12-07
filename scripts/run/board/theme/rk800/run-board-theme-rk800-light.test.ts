import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_data } from './run-board-theme-rk800-data'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_light } from './run-board-theme-rk800-light'
import { run_board_theme_rk800_scrub } from './run-board-theme-rk800-scrub'

// The rk800 theme's bands of light over a ROW's reconstruction view: the thin band on the head's
// column while it rewinds, and the sweep crossing the area once as the reconstruction completes —
// both tint the cells they pass and move no glyph.

const { REWIND, SWEEP, lights } = run_board_theme_rk800_light
const { TIMELINE } = run_board_theme_rk800_data
const { scrub_of } = run_board_theme_rk800_scrub
const { draw_at } = run_board_theme_rk800_fixture
// The demo's ROW: its head playing, rewinding, and the tick its lane has typed on.
const PLAYING = 40
const REWINDING = 120
const TYPED = 140

interface Lit {
	// The columns of the board whose style the lights changed, in order.
	columns: Array<number>
	// Whether every glyph stands as it did.
	is_text_kept: boolean
	head_x: number
}

function lit_at(tick: number): Lit {
	const draw = draw_at('r', tick)
	const scrub = scrub_of(draw)
	const before = draw.grid.map((row) => row.map(([ch, style]) => [ch, style] as const))

	lights(scrub)

	const changed = draw.grid.flatMap((row, y) =>
		row.flatMap(([, style], x) => (style === before[y]?.[x]?.[1] ? [] : x)),
	)

	return {
		columns: [...new Set(changed)].toSorted((left, right) => left - right),
		is_text_kept: draw.grid.every((row, y) => row.every(([ch], x) => ch === before[y]?.[x]?.[0])),
		head_x: scrub.pane.box.x + TIMELINE.track_x + scrub.head,
	}
}

describe('run_board_theme_rk800_light.lights while the head rewinds', () => {
	it('tints the head’s column and one each side, every glyph left as it stands', () => {
		const lit = lit_at(REWINDING)

		expect(lit.columns).toStrictEqual([lit.head_x - 1, lit.head_x, lit.head_x + 1])
		expect(lit.columns).toHaveLength(REWIND.band)
		expect(lit.is_text_kept).toBe(true)
	})

	it('tints nothing while the head plays', () => {
		expect(lit_at(PLAYING).columns).toStrictEqual([])
	})
})

describe('run_board_theme_rk800_light.lights as the reconstruction completes', () => {
	it('crosses the area left to right from the tick after the completion', () => {
		const [early, late] = [lit_at(TYPED + 2), lit_at(TYPED + SWEEP.ticks - 2)]

		expect(lit_at(TYPED).columns).toStrictEqual([])
		expect(early.columns.length).toBeGreaterThan(0)
		expect(early.columns.length).toBeLessThanOrEqual(SWEEP.band)
		expect(late.columns[0]).toBeGreaterThan(early.columns.at(-1) ?? 0)
		expect(late.is_text_kept).toBe(true)
	})

	it('has left the area once its ticks are over', () => {
		expect(lit_at(TYPED + SWEEP.ticks + 1).columns).toStrictEqual([])
	})
})
