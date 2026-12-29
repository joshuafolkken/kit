import { run_board_theme_host_settle } from '#scripts/run/board/theme/host/run-board-theme-host-settle'
import { describe, expect, it } from 'vitest'
import { board_smooth_exceptions, type Kind } from './board-smooth-exceptions'

const ESC = '\u{1B}'

// The accepted exceptions to "smooth on equals smooth off at every tick boundary": each a named
// decision, its reach read off the board's own code, and a differing cell judged by the part of its
// style that differs and, for a row tail, where and for how long.

const { EXCEPTIONS, TAIL_WIDTH, WASH_REACH, judged, parts_of, style_kind } = board_smooth_exceptions
const { ROW_SETTLE_TICKS } = run_board_theme_host_settle
const COLUMNS = 200
// Row 16, columns 105-107 (0-based indices on a 200-column board).
const TAIL = [3104, 3105, 3106]
const FG = `${ESC}[38;2;150;215;160m`
const FG_EASED = `${ESC}[38;2;235;255;235m`
const BG = `${ESC}[48;2;6;6;6m`
const BG_NEAR = `${ESC}[48;2;4;6;8m`
const BG_FAR = `${ESC}[48;2;18;6;6m`
const BOLD = `${ESC}[1m`

function kind_of(on: string, off: string): Kind {
	return style_kind(parts_of(on), parts_of(off))
}

function tails(count: number): Array<Kind> {
	return Array.from({ length: count }, () => 'row_tail')
}

describe('board_smooth_exceptions — the list', () => {
	it('names each exception with the decision that made it', () => {
		expect(EXCEPTIONS.map(({ kind }) => kind)).toStrictEqual(['wash', 'row_tail'])
		expect(EXCEPTIONS.every(({ decision }) => /\([\da-f]{9}\)$/u.test(decision))).toBe(true)
	})

	it('reads its reach off the code: half a wash step, the settling tail', () => {
		expect(WASH_REACH).toBe(3)
		expect(TAIL_WIDTH).toBe(3)
	})
})

describe('board_smooth_exceptions.style_kind', () => {
	it('accepts a background within the wash reach as a wash, not one further', () => {
		expect(kind_of(`${FG}${BG_NEAR}`, `${FG}${BG}`)).toBe('wash')
		expect(kind_of(`${FG}${BG_FAR}`, `${FG}${BG}`)).toBe('real')
	})

	it('takes a foreground that differs, its background equal or washed, as a row tail', () => {
		expect(kind_of(`${FG_EASED}${BG}`, `${FG}${BG}`)).toBe('row_tail')
		expect(kind_of(`${FG_EASED}${BG_NEAR}`, `${FG}${BG}`)).toBe('row_tail')
	})

	it('calls any other attribute that differs real', () => {
		expect(kind_of(`${FG}${BG}${BOLD}`, `${FG}${BG}`)).toBe('real')
	})
})

describe('board_smooth_exceptions.judged', () => {
	it('accepts a tail of at most its width on one row in a ROW scene', () => {
		const context = { scene: 'r' as const, columns: COLUMNS, run: 0 }

		expect(judged(tails(TAIL.length), TAIL, context)).toStrictEqual(tails(TAIL.length))
		expect(judged(tails(2), [COLUMNS - 1, COLUMNS], { ...context, run: 0 })).toContain('real')
	})

	it('calls the tail shape real elsewhere: wider, broken, another scene, or settling too long', () => {
		const context = { scene: 'r' as const, columns: COLUMNS, run: 0 }
		const four = [...TAIL, 3107]

		expect(judged(tails(four.length), four, context)).toContain('real')
		expect(judged(tails(2), [3104, 3106], context)).toContain('real')
		expect(judged(tails(TAIL.length), TAIL, { ...context, scene: 'n' })).toContain('real')
		expect(judged(tails(TAIL.length), TAIL, { ...context, run: ROW_SETTLE_TICKS })).toContain(
			'real',
		)
	})

	it('counts the boundaries a tail shows in a row, and starts again after one without', () => {
		const context = { scene: 'r' as const, columns: COLUMNS, run: 0 }

		judged(tails(TAIL.length), TAIL, context)
		judged(tails(TAIL.length), TAIL, context)
		expect(context.run).toBe(2)
		judged([], [], context)
		expect(context.run).toBe(0)
	})
})
