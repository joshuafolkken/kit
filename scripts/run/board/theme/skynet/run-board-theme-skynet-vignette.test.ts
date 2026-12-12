import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_frame } from '#scripts/run/board/theme/host/run-board-theme-host-frame'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	ThemeLayout,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_skynet_vignette } from './run-board-theme-skynet-vignette'
import { run_board_theme_skynet_vision } from './run-board-theme-skynet-vision'

// The TERMINATOR vision worked out once a frame: every cell the colour the vision gives it alone,
// rounded to the steps smoothness off draws.

const { HOST } = run_board_theme_host_fixture
const { stepped } = run_board_theme_host_frame
const { state_of } = run_board_theme_host_state
const { vignettes } = run_board_theme_skynet_vignette
const { vignette } = run_board_theme_skynet_vision
const SMALL: ThemeLayout = { ...HOST.layout, w: 30, h: 9 }
// Moments over a notice's build: whole ticks and between them, the red pulsing.
const TIMES = [0, 12, 12.5, 40.25, 90]

// The cells of `layout` where the worked-out vision differs from the vision worked alone at `state`.
function differing(layout: ThemeLayout, state: ThemeState): Array<string> {
	const shaded = vignettes(layout)
	const cells = Array.from({ length: layout.w * layout.h }, (_, index) => ({
		x: index % layout.w,
		y: Math.floor(index / layout.w),
	}))

	return cells
		.filter(({ x, y }) => {
			const alone = stepped(vignette(layout, { y, x }, state.tick, state))

			return shaded(x, y, state.tick, state) !== alone
		})
		.map(({ x, y }) => `${String(x)},${String(y)}`)
}

describe('run_board_theme_skynet_vignette.vignettes', () => {
	it.each(TIMES)('gives every cell the vision’s own colour, rounded, at %d ticks', (time) => {
		const state = state_of(SMALL, HOST.events.n, time)

		expect(differing(SMALL, state)).toStrictEqual([])
	})

	it('works a cell outside the layout out alone', () => {
		const state = state_of(SMALL, HOST.events.n, 12.5)
		const outside = { y: 0, x: SMALL.w + 2 }

		expect(vignettes(SMALL)(outside.x, outside.y, state.tick, state)).toBe(
			stepped(vignette(SMALL, outside, state.tick, state)),
		)
	})

	it('works the frame out again as the time moves within a tick', () => {
		const shaded = vignettes(SMALL)
		const [early, late] = [0.1, 0.9].map((share) => state_of(SMALL, HOST.events.n, 30 + share))

		if (early === undefined || late === undefined) throw new Error('no state')
		shaded(0, 0, early.tick, early)

		expect(shaded(0, 0, late.tick, late)).toBe(stepped(vignette(SMALL, { y: 0, x: 0 }, 30, late)))
	})
})
