import type { Channel } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { describe, expect, it } from 'vitest'
import { run_board_theme_rk800_fixture } from './run-board-theme-rk800-fixture'
import { run_board_theme_rk800_scrub, type Scrub } from './run-board-theme-rk800-scrub'

// joshuafolkken/kit#9096: the rk800 theme's reconstruction scrub — how far the lane's typing has
// played, the head's way along the track to its two stops, the clues confirmed, and the timeline.

const {
	head_ms,
	head_share,
	is_confirming,
	play_share,
	played_of,
	read_age,
	scrub_of,
	stop_cell,
	stretch_at,
	time_code,
	timeline,
	track_cell,
} = run_board_theme_rk800_scrub
const { HOST, draw_at, row_text, state_at } = run_board_theme_rk800_fixture
// The demo's ROW starts typing on tick 10; its head plays forward, then rewinds, then the lane has
// typed.
const START = 10
const PLAYING = START + 30
const WAITING = START + 90
const REWINDING = START + 110
const BACK = START + 120
const TYPED = 400
// A lane whose objective's menu stays its full 42 ticks, a hundred letters past it.
const LEAD = 42
const TOTAL = 142
// The moments of the investigation, in shares of the typing: the head at the track's end, the first
// clue confirmed, the head back at the track's start.
const ANALYSED = 0.53
const FIRST = 0.75
const BACK_SHARE = 0.83
// The middles of the track's two stretches.
const END_STOP = 0.96
const START_STOP = 0.115
const WIDE = 201
const PRECISION = 6
// The area's pane: its first row on the board; the timeline's rows in the pane.
const PANE_TOP = HOST.layout.area_top + 1
const STATUS_ROW = 4
const TRACK_ROW = 5
const UNDER_ROW = 6

function pane_row(scrub: Scrub, y: number): string {
	return row_text(scrub.pane.grid, PANE_TOP + y).slice(0, scrub.pane.box.w)
}

// The demo's ROW at `tick` with the timeline laid on its emptied pane, as the view lays it.
function laid_at(tick: number): Scrub {
	const scrub = scrub_of(draw_at('r', tick))

	run_board_theme_draw.clear_pane(scrub.pane)
	timeline(scrub)

	return scrub
}

// A lane of `TOTAL` letters that has typed `length` of them.
function lane_typing(length: number): Channel {
	return { ...state_at('r', PLAYING).row, is_typing: true, length, total: TOTAL }
}

describe('run_board_theme_rk800_scrub.play_share', () => {
	it('plays from the end of the lane’s first ticks to its last letter, whole once typed', () => {
		const { row } = state_at('r', PLAYING)

		expect(play_share(lane_typing(LEAD))).toBe(0)
		expect(play_share(lane_typing(LEAD + 50))).toBe(0.5)
		expect(play_share({ ...row, is_typing: false })).toBe(1)
	})
})

describe('run_board_theme_rk800_scrub.head_share', () => {
	it('plays forward to the first stop, waits there, then goes back to the second', () => {
		const shares = [0, ANALYSED / 2, ANALYSED, FIRST, BACK_SHARE, 1].map((share) =>
			head_share(share),
		)
		const stops = [0, END_STOP / 2, END_STOP, END_STOP, START_STOP, START_STOP]

		for (const [index, share] of shares.entries()) {
			expect(share).toBeCloseTo(stops[index] ?? 0, PRECISION)
		}
	})
})

describe('run_board_theme_rk800_scrub.stop_cell', () => {
	it('stops the head on the middle of each clue’s stretch', () => {
		expect([stop_cell(0, WIDE), stop_cell(1, WIDE)]).toStrictEqual([192, 23])
	})
})

describe('run_board_theme_rk800_scrub.stretch_at', () => {
	it('lays the first stretch at the track’s end and the second at its start', () => {
		expect([190, 20, 100].map((index) => stretch_at(index, WIDE))).toStrictEqual([0, 1, -1])
	})
})

describe('run_board_theme_rk800_scrub.played_of', () => {
	it('confirms the first clue at its moment and both once the lane has typed', () => {
		const before = played_of(lane_typing(LEAD + 74))
		const first = played_of(lane_typing(LEAD + 75))
		const typed = played_of({ ...lane_typing(TOTAL), is_typing: false, cooled: 5 })

		expect([before.confirmed, before.since]).toStrictEqual([0, -1])
		expect([first.share, first.span, first.confirmed, first.since]).toStrictEqual([
			FIRST,
			100,
			1,
			0,
		])
		expect([typed.share, typed.confirmed, typed.since]).toStrictEqual([1, 2, 5])
	})
})

describe('run_board_theme_rk800_scrub.is_confirming', () => {
	it('holds for the latest clue on the tick it is confirmed alone', () => {
		expect([
			is_confirming({ confirmed: 1, since: 0 }, 0),
			is_confirming({ confirmed: 1, since: 1 }, 0),
			is_confirming({ confirmed: 1, since: 0 }, 1),
			is_confirming({ confirmed: 0, since: -1 }, 0),
		]).toStrictEqual([true, false, false, false])
	})
})

describe('run_board_theme_rk800_scrub.scrub_of', () => {
	it('reads the row’s three clues one after another, all once the lane has typed', () => {
		const founds = [PLAYING, WAITING, TYPED].map((tick) => scrub_of(draw_at('r', tick)).found)

		expect(scrub_of(draw_at('r', PLAYING)).cards).toHaveLength(3)
		expect(founds).toStrictEqual([0, 3, 3])
	})

	it('rewinds between the first clue’s confirmation and the head’s return', () => {
		const ticks = [WAITING, REWINDING, BACK, TYPED]

		expect(ticks.map((tick) => scrub_of(draw_at('r', tick)).is_rewinding)).toStrictEqual([
			false,
			true,
			false,
			false,
		])
	})

	it('stands the head on the second stop, both clues confirmed, once the lane has typed', () => {
		const done = scrub_of(draw_at('r', TYPED))

		expect([done.is_done, done.confirmed]).toStrictEqual([true, 2])
		expect(done.head).toBe(stop_cell(1, done.width))
	})
})

describe('run_board_theme_rk800_scrub.read_age', () => {
	it('counts the ticks since a clue was read: under 0 unread, endless once typed', () => {
		const playing = scrub_of(draw_at('r', PLAYING))
		const waiting = scrub_of(draw_at('r', WAITING))
		const typed = scrub_of(draw_at('r', TYPED))

		expect(read_age(playing, 0)).toBeLessThan(0)
		expect(read_age(waiting, 0)).toBeGreaterThan(read_age(waiting, 2))
		expect(read_age(waiting, 2)).toBeGreaterThan(0)
		expect(read_age(typed, 0)).toBe(Infinity)
	})
})

describe('run_board_theme_rk800_scrub.track_cell', () => {
	it('dashes the first stretch while its clue is open and hides the second', () => {
		const scrub = scrub_of(draw_at('r', PLAYING))

		expect(track_cell(stop_cell(0, scrub.width), scrub)[0]).toBe('╍')
		expect(track_cell(stop_cell(1, scrub.width), scrub)[0]).toBe('━')
		expect(track_cell(scrub.head, scrub)[0]).toBe('┃')
	})

	it('draws the first stretch solid and the second dashed once the first clue is confirmed', () => {
		const scrub = scrub_of(draw_at('r', REWINDING))

		expect(track_cell(stop_cell(0, scrub.width), scrub)[0]).toBe('━')
		expect(track_cell(stop_cell(1, scrub.width), scrub)[0]).toBe('╍')
	})

	it('draws the line white where the head has played', () => {
		const scrub = scrub_of(draw_at('r', WAITING))
		const middle = Math.floor(scrub.width / 2)

		expect(track_cell(middle, scrub)).not.toStrictEqual(track_cell(middle, { ...scrub, head: 0 }))
	})
})

describe('run_board_theme_rk800_scrub.time_code', () => {
	it('reads how far the typing stands at the head, in seconds and thousandths', () => {
		const scrub = scrub_of(draw_at('r', WAITING))

		expect(head_ms(scrub)).toBe(4423)
		expect(time_code(scrub)).toBe('04:423')
		expect(time_code({ ...scrub, head: 0 })).toBe('00:000')
	})
})

describe('run_board_theme_rk800_scrub.timeline', () => {
	it('lays the status and the count over the track, the keys at its ends', () => {
		const scrub = laid_at(PLAYING)

		expect(pane_row(scrub, STATUS_ROW)).toContain('RECONSTRUCT INCOMPLETE')
		expect(pane_row(scrub, STATUS_ROW)).toContain('EVENTS ANALYZED 0/1')
		expect(pane_row(scrub, TRACK_ROW)).toMatch(/L2\]? +[━╍┃]+ +\[?R2/u)
	})

	it('counts the second clue in and offers Exit once the first is confirmed', () => {
		const scrub = laid_at(BACK)

		expect(pane_row(scrub, STATUS_ROW)).toContain('EVENTS ANALYZED 1/2')
		expect(pane_row(scrub, UNDER_ROW)).toContain(time_code(scrub))
		expect(pane_row(scrub, UNDER_ROW)).toContain('○ Exit')
	})
})
