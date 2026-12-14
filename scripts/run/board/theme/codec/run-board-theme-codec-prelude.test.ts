import { run_board_theme_host_fixture } from '#scripts/run/board/theme/host/run-board-theme-host-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type {
	Grid,
	ThemeState,
	ThemeTimeline,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { describe, expect, it } from 'vitest'
import { run_board_theme_codec_prelude } from './run-board-theme-codec-prelude'

// The codec NOTICE's prelude before its ALERT: the blackout with the name large then small, then the
// big pink "!" with the sting.

const {
	PEAK,
	PRELUDE,
	STING_FROM,
	TYPED_FROM,
	WHINE_FROM,
	alert_state,
	bang_of,
	is_prelude,
	prelude,
} = run_board_theme_codec_prelude
const { HOST } = run_board_theme_host_fixture
const { PEAK_TICKS, state_of } = run_board_theme_host_state
const NOTICE: ThemeTimeline = { notice: [{ start: 0, text: 'NOTICE' }], progress: [], row: [] }
const IDLE: ThemeTimeline = { notice: [], progress: [], row: [] }
const ROWS = 20
const COLUMNS = 60
const NAME_SMALL_AGE = 30
const BANG_AGE = 45
const SMALL_NAME = 'J O S H U A'

// The notice typing `age` ticks in.
function typing(age: number): ThemeState {
	const state = state_of(HOST.layout, NOTICE, age)

	return { ...state, notice: { ...state.notice, index: 0, is_typing: true, age, total: age } }
}

// A board of `x` in every cell, so a cell drawn over shows.
function blank(): Grid {
	return Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, () => ['x', '']))
}

function drawn(age: number): Array<string> {
	const grid = blank()

	prelude(grid, typing(age))

	return grid.map((row) => row.map(([ch]) => ch).join(''))
}

describe('run_board_theme_codec_prelude beats', () => {
	it('orders the sting, the whine and the typing inside the longer notice', () => {
		expect(STING_FROM).toBeLessThan(PRELUDE)
		expect(WHINE_FROM).toBeGreaterThan(STING_FROM)
		expect(TYPED_FROM).toBe(WHINE_FROM)
		expect(PEAK).toBe(PEAK_TICKS + PRELUDE)
	})

	it('is the prelude only while a notice types before the ALERT starts', () => {
		expect(is_prelude(typing(0))).toBe(true)
		expect(is_prelude(typing(PRELUDE))).toBe(false)
		expect(is_prelude(state_of(HOST.layout, IDLE, 0))).toBe(false)
	})

	it('counts the ALERT from the prelude’s end, an idle state kept', () => {
		const idle = state_of(HOST.layout, IDLE, 0)

		expect(alert_state(typing(PRELUDE + 3)).notice.age).toBe(3)
		expect(alert_state(idle)).toBe(idle)
	})
})

describe('run_board_theme_codec_prelude.prelude', () => {
	it('blacks the board out with the name large, then small and letter-spaced', () => {
		const large = drawn(0)
		const small = drawn(NAME_SMALL_AGE)

		expect(large.join('')).not.toContain('x')
		expect(large.join('')).not.toContain(SMALL_NAME)
		expect(small.join('')).toContain(SMALL_NAME)
	})

	it('draws the big "!" in the middle of the board after the blackout', () => {
		const look = bang_of(ROWS, COLUMNS)
		const board = drawn(BANG_AGE)

		expect(board[look.y]?.slice(look.x, look.x + look.width)).toBe(' '.repeat(look.width))
		expect(board[0]).toBe('x'.repeat(COLUMNS))
	})

	it('leaves the board as it is outside the prelude', () => {
		const grid = blank()

		prelude(grid, typing(PRELUDE))

		expect(grid).toStrictEqual(blank())
	})
})

describe('run_board_theme_codec_prelude.bang_of', () => {
	it('centres a bar over a gap over a dot, as tall as its share of the board', () => {
		const look = bang_of(ROWS, COLUMNS)

		expect(look.bar + look.gap + look.dot).toBe(12)
		expect(look.x).toBe(Math.floor((COLUMNS - look.width) / 2))
	})

	it('keeps the least height and width on a tiny board', () => {
		const look = bang_of(2, 4)

		expect(look.bar + look.gap + look.dot).toBe(5)
		expect(look.width).toBe(2)
	})
})
