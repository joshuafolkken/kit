import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import { run_board_render } from './render/run-board-render'
import { run_board_render_fixture } from './render/run-board-render-fixture'
import { run_board_render_title } from './render/run-board-render-title'
import { run_board_fit } from './run-board-fit'
import type { BoardRow } from './run-board-layout'
import type { PinnedIssue } from './run-board-pinned-graphql'

// joshuafolkken/kit#8247: every rule keeps one width for a terminal width — with no lane row, any number
// of them, short titles or long — and never runs past the pane, themed or not.

const { EMPTY_LAYOUT, NOW, board_usage, header, note } = run_board_render_fixture
const { width_of } = run_board_fit
const TALL = 200
const COLUMNS = 160
// Narrower than a lane row's full title, wide enough for every rule's own label and column heads.
const NARROW = 60
// joshuafolkken/kit#8663: narrower than the rule width (about 118), and wider than it but narrower than
// a whole lane row with its tail.
const UNDER_RULE = 100
const OVER_RULE = 122
// The closed pin's row is the panel's widest.
const CLOSED_PIN = 8591
const PINNED: ReadonlyArray<PinnedIssue> = [
	{ number: CLOSED_PIN, is_closed: true, closed_ms: NOW },
	{ number: 8353, is_closed: false, closed_ms: undefined },
]
const FIRST_LANE = 8240
const LANE_COUNT = 4
const SHORT_TITLE = 'Short'
const LONG_TITLE = 'A lane title far longer than the title column the board cuts every title to'
const RULE_MARKS = ['── ', '▾ ', '▸ ']
const SHORT_LANE = 12
const ONE_DIGIT_LANE = 9
const LONG_LANE = 10_001
const { TITLE_LIMIT } = run_board_render_title

function lane(number: number, title: string): BoardRow {
	return {
		number,
		title,
		kind: undefined,
		state: 'running',
		status: { state: 'running', started_ms: NOW, phase_ms: NOW, track: ['implement'] },
		waits: [],
	}
}

function lanes(count: number, title = SHORT_TITLE): Array<BoardRow> {
	return Array.from({ length: count }, (_, index) => lane(FIRST_LANE + index, title))
}

// The watch panel's pins, a frame drawn before the first usage lands, and the rows not yet reached —
// a four-digit one where none is given.
interface Extra {
	pinned?: ReadonlyArray<PinnedIssue>
	is_unsampled?: boolean
	unreached?: Array<BoardRow>
}

function unreached_of(extra: Extra): Array<BoardRow> {
	return extra.unreached ?? [lane(FIRST_LANE - 1, SHORT_TITLE)]
}

function rendered(
	active: Array<BoardRow>,
	is_themed: boolean,
	columns: number,
	extra: Extra = {},
): Array<string> {
	const board = header({
		layout: { ...EMPTY_LAYOUT, active, unreached: unreached_of(extra) },
		occupied_count: active.length,
		lane_limit: LANE_COUNT,
		usages: extra.is_unsampled === true ? undefined : board_usage(new Map()),
		theme: is_themed ? 'wopr' : undefined,
	})
	const lines = run_board_render.render({
		header: board,
		notes: [note(NOW, 'seen')],
		size: { rows: TALL, columns },
		folded: new Set(),
		pinned: extra.pinned ?? [],
	})

	return lines.map((line) => stripVTControlCharacters(line))
}

function rules_of(lines: ReadonlyArray<string>): Array<number> {
	return lines
		.filter((line) => RULE_MARKS.some((mark) => line.startsWith(mark)))
		.map((line) => width_of(line))
}

function rule_widths(
	active: Array<BoardRow>,
	is_themed: boolean,
	columns = COLUMNS,
): Array<number> {
	return rules_of(rendered(active, is_themed, columns))
}

// The column a lane row's cut title ends in, its ellipsis included.
function title_end(line: string): number {
	return width_of(line.slice(0, line.indexOf('…') + 1))
}

function lane_line(lines: ReadonlyArray<string>, number: number): string {
	return lines.find((line) => line.includes(` ${String(number)} `)) ?? ''
}

// The column a lane row's number ends in.
function number_end(lines: ReadonlyArray<string>, number: number): number {
	const line = lane_line(lines, number)
	const digits = ` ${String(number)}`

	return width_of(line.slice(0, line.indexOf(digits) + digits.length))
}

// The column a lane row's number starts in: where a four-digit number starts, its column holding no
// blank before a shorter one.
function number_start(lines: ReadonlyArray<string>, number: number): number {
	return number_end(lines, number) - String(number).length
}

// How many columns a lane's cut long title takes, its ellipsis included.
function title_width(number: number, is_themed: boolean): number {
	const line = lane_line(rendered([lane(number, LONG_TITLE)], is_themed, COLUMNS), number)

	const lead = line.slice(0, line.indexOf(LONG_TITLE.slice(0, 1)))

	return title_end(line) - width_of(lead)
}

describe.each([false, true])('run_board_render rule width (themed: %s)', (is_themed) => {
	it('draws every rule at one width with no lane row and with four', () => {
		const none = rule_widths([], is_themed)
		const four = rule_widths(lanes(LANE_COUNT), is_themed)

		expect(none.length).toBeGreaterThan(1)
		expect(new Set(none)).toStrictEqual(new Set([Math.max(...four)]))
		expect(new Set(four)).toStrictEqual(new Set(none))
	})

	it('draws the rules at one width for short titles and titles past the title column', () => {
		const short = rule_widths(lanes(1, SHORT_TITLE), is_themed)
		const long = rule_widths(lanes(1, LONG_TITLE), is_themed)

		expect(new Set(short)).toStrictEqual(new Set(long))
		expect(new Set(short).size).toBe(1)
	})

	it.each([12, 10_001])('ends every rule where lane #%i’s full title ends', (number) => {
		const active = [lane(number, LONG_TITLE)]
		const lines = rendered(active, is_themed, COLUMNS)
		const row = lines.find((line) => line.includes(` ${String(number)} `)) ?? ''
		const ends = new Set([title_end(row)])

		expect(new Set(rules_of(lines))).toStrictEqual(ends)
	})

	// joshuafolkken/kit#8957: a frame drawn before the first usage lands draws no cells, yet its rules
	// already run as wide as they will once the usage lands.
	it('draws every rule at one width before the usage lands and after', () => {
		const before = rules_of(rendered(lanes(1), is_themed, COLUMNS, { is_unsampled: true }))
		const after = rule_widths(lanes(1), is_themed)

		expect(new Set(before)).toStrictEqual(new Set(after))
		expect(new Set(after).size).toBe(1)
	})

	it('ends every rule at the pane edge where the pane is narrower than a full title', () => {
		const widths = [
			...rule_widths([], is_themed, NARROW),
			...rule_widths(lanes(1), is_themed, NARROW),
		]

		expect(new Set(widths)).toStrictEqual(new Set([NARROW]))
	})
})

describe.each([false, true])(
	'run_board_render rule width between panes (themed: %s)',
	(is_themed) => {
		it('ends every rule at the pane edge where the pane is narrower than the rule width', () => {
			const widths = [
				...rule_widths([], is_themed, UNDER_RULE),
				...rule_widths(lanes(1), is_themed, UNDER_RULE),
			]

			expect(new Set(widths)).toStrictEqual(new Set([UNDER_RULE]))
		})

		it('keeps the rule width where the pane is wider than it but narrower than a whole lane row', () => {
			const wide = rule_widths([], is_themed)
			const over = rule_widths(lanes(1), is_themed, OVER_RULE)

			expect(Math.max(...wide)).toBeLessThan(OVER_RULE)
			expect(new Set(over)).toStrictEqual(new Set(wide))
		})

		it('ends the watch panel’s widest pin at the pane edge where the pane is narrower than the rule width', () => {
			const lines = rendered([], is_themed, UNDER_RULE, { pinned: PINNED })
			const pin = lines.find((line) => line.includes(`✅ ${String(CLOSED_PIN)}`)) ?? ''

			expect(width_of(pin)).toBe(UNDER_RULE)
		})
	},
)

// joshuafolkken/kit#9998: a lane's digit count moves neither the rule nor where its number ends; a number
// past four digits takes its extra columns from the title.
describe.each([false, true])('run_board_render number column (themed: %s)', (is_themed) => {
	it('draws every rule at one width with no lane, lane #12 and lane #10001', () => {
		const widths = [
			...rule_widths([], is_themed),
			...rule_widths([lane(SHORT_LANE, LONG_TITLE)], is_themed),
			...rule_widths([lane(LONG_LANE, LONG_TITLE)], is_themed),
		]

		expect(new Set(widths).size).toBe(1)
	})

	it('cuts a five-digit lane’s title one column shorter than a two-digit lane’s', () => {
		expect(title_width(LONG_LANE, is_themed)).toBe(TITLE_LIMIT - 1)
		expect(title_width(SHORT_LANE, is_themed)).toBe(TITLE_LIMIT)
	})

	it('ends every lane number in one column in a frame drawn before the usage lands', () => {
		const active = [lane(SHORT_LANE, SHORT_TITLE), lane(LONG_LANE, SHORT_TITLE)]
		const lines = rendered(active, is_themed, COLUMNS, { is_unsampled: true })

		expect(number_end(lines, SHORT_LANE)).toBe(number_end(lines, LONG_LANE))
	})
})

// joshuafolkken/kit#10001: the number column is as wide as the widest number shown, so a board of
// short numbers draws no blank before them; its title column takes the columns left, so rows, rules
// and the theme's effects keep their columns whatever the widest number's digit count.
describe.each([false, true])('run_board_render short number column (themed: %s)', (is_themed) => {
	function only(active: Array<BoardRow>): Array<string> {
		return rendered(active, is_themed, COLUMNS, { unreached: [] })
	}

	it.each([ONE_DIGIT_LANE, SHORT_LANE])(
		'draws lane #%i with no blank before its number, its row ending where the rules do',
		(number) => {
			const lines = only([lane(number, LONG_TITLE)])
			const base = only([lane(FIRST_LANE, LONG_TITLE)])

			expect(number_start(lines, number)).toBe(number_start(base, FIRST_LANE))
			const end = title_end(lane_line(lines, number))

			expect(new Set(rules_of(lines))).toStrictEqual(new Set([end]))
		},
	)

	it('draws every rule at one width with no numbered row and one-, four- and five-digit lanes', () => {
		const widths = [
			...rules_of(only([])),
			...rules_of(only([lane(ONE_DIGIT_LANE, LONG_TITLE)])),
			...rules_of(only([lane(FIRST_LANE, LONG_TITLE)])),
			...rules_of(only([lane(LONG_LANE, LONG_TITLE)])),
		]

		expect(new Set(widths).size).toBe(1)
	})

	it('keeps the row end and the rules where a two-digit lane joins a one-digit one', () => {
		const before = only([lane(ONE_DIGIT_LANE, LONG_TITLE)])
		const after = only([lane(ONE_DIGIT_LANE, LONG_TITLE), lane(SHORT_LANE, LONG_TITLE)])
		const end = title_end(lane_line(before, ONE_DIGIT_LANE))

		expect(title_end(lane_line(after, ONE_DIGIT_LANE))).toBe(end)
		expect(title_end(lane_line(after, SHORT_LANE))).toBe(end)
		expect(rules_of(after)).toStrictEqual(rules_of(before))
	})
})
