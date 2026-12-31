import xterm from '@xterm/headless'
import { run_board_render_fixture } from '#scripts/run/board/render/run-board-render-fixture'
import { run_board_control_characters } from '#scripts/run/board/run-board-control-characters'
import { run_board_fit } from '#scripts/run/board/run-board-fit'
import { run_board_heading_icons } from '#scripts/run/board/run-board-heading-icons'
import { run_board_labels } from '#scripts/run/board/run-board-labels'
import type { BoardRow } from '#scripts/run/board/run-board-layout'
import { describe, expect, it, vi } from 'vitest'
import { run_board_web_widths } from './run-board-web-widths'

const { CSI } = run_board_control_characters

// The served board's width provider, driven the way xterm.js drives it: a real `@xterm/headless`
// terminal with the provider registered, each text written from the first column and measured by the
// column its cursor stops at — which must be the board's own width of the text (`run_board_fit.width_of`).

const { Terminal: TERMINAL } = xterm
const COLUMNS = 200
const ROWS = 2
// The cursor home and the line erased, so each text is measured from the first column.
const FROM_HOME = `${CSI}H${CSI}2K`
// The glyphs the board drew before, newer than Unicode 11.
const KNOT = String.fromCodePoint(0x1_fa_a2)
const LOW_BATTERY = String.fromCodePoint(0x1_fa_ab)
const ZWJ = '‍'
const VS15 = '︎'
const VS16 = '️'
const COMBINING_ACUTE = '́'
const FAMILY = ['👨', '👩', '👧', '👦'].join(ZWJ)
const { EMPTY_LAYOUT, header, lines_of } = run_board_render_fixture
const HELD = 9301
const TITLED = 9302
const WAITING = 9303
// The longer graphemes the provider keeps (`GRAPHEMES_KEPT`), and CJK ideographs to build as many
// distinct ones from, each with a combining mark.
const KEPT = 10_000
const FIRST_IDEOGRAPH = 0x4e_00
// The fields of xterm.js's character properties, from the lowest: the join flag, the width, the state.
const JOIN_FLAG = 1
const WIDTH_WEIGHT = 2
const WIDTH_SPAN = 4
const STATE_WEIGHT = 8

type Emulator = InstanceType<typeof TERMINAL>
type Provider = typeof run_board_web_widths.PROVIDER

interface Properties {
	is_joined: boolean
	width: number
	state: number
}

function row(number: number): BoardRow {
	return {
		number,
		title: `Title of ${String(number)}`,
		kind: 'bug',
		state: 'waiting',
		status: undefined,
		waits: [],
	}
}

function properties_in(value: number): Properties {
	return {
		is_joined: value % WIDTH_WEIGHT === JOIN_FLAG,
		width: Math.floor(value / WIDTH_WEIGHT) % WIDTH_SPAN,
		state: Math.floor(value / STATE_WEIGHT),
	}
}

// The properties a combining mark after the `index`-th ideograph gets: a new longer grapheme each.
function marked(provider: Provider, index: number): Properties {
	const ideograph = FIRST_IDEOGRAPH + index
	const alone = provider.charProperties(ideograph, 0)

	return properties_in(provider.charProperties(COMBINING_ACUTE.codePointAt(0) ?? 0, alone))
}

// A provider of its own module, its table of longer graphemes empty.
async function fresh_provider(): Promise<Provider> {
	vi.resetModules()
	const module = await import('./run-board-web-widths')

	return module.run_board_web_widths.PROVIDER
}

// A terminal laying its cells out by the board's measure, as the served page's does.
function board_terminal(): Emulator {
	const terminal = new TERMINAL({ cols: COLUMNS, rows: ROWS, allowProposedApi: true })

	run_board_web_widths.register(terminal.unicode)

	return terminal
}

// The cells each text takes in `terminal`: the column its cursor stops at, written from the first.
async function cells_of(terminal: Emulator, texts: ReadonlyArray<string>): Promise<Array<number>> {
	const cells: Array<number> = []

	for (const text of texts) {
		terminal.write(`${FROM_HOME}${text}`, () => {
			cells.push(terminal.buffer.active.cursorX)
		})
	}

	await new Promise<void>((resolve) => {
		terminal.write('', resolve)
	})

	return cells
}

async function measured(texts: ReadonlyArray<string>): Promise<Array<number>> {
	const terminal = board_terminal()
	const cells = await cells_of(terminal, texts)

	terminal.dispose()

	return cells
}

function board_widths(texts: ReadonlyArray<string>): Array<number> {
	return texts.map((text) => run_board_fit.width_of(text))
}

describe('run_board_web_widths.register', () => {
	it('makes the provider the terminal lays its cells out by', () => {
		const terminal = board_terminal()

		expect(terminal.unicode.activeVersion).toBe(run_board_web_widths.PROVIDER.version)
		expect(terminal.unicode.versions).toContain(run_board_web_widths.PROVIDER.version)
		terminal.dispose()
	})
})

describe('run_board_web_widths — single glyphs in a terminal', () => {
	it('gives the knot and the low battery two cells, as the board counts them', async () => {
		const texts = [KNOT, LOW_BATTERY]

		expect(await measured(texts)).toStrictEqual([2, 2])
		expect(board_widths(texts)).toStrictEqual([2, 2])
	})

	it('gives an emoji-style selector (VS16) sequence two cells', async () => {
		const texts = [`❤${VS16}`, `☀${VS16}`, `✔${VS16}`]

		expect(await measured(texts)).toStrictEqual([2, 2, 2])
		expect(board_widths(texts)).toStrictEqual([2, 2, 2])
	})

	it('draws a printable ASCII run one cell a character', async () => {
		const text = 'josh run:board ~ 0123456789'

		expect(await measured([text])).toStrictEqual([text.length])
	})

	it('gives CJK two cells a character and half-width kana one', async () => {
		const texts = ['漢字', 'カタカナ', 'ｶﾀｶﾅ']

		expect(await measured(texts)).toStrictEqual([4, 8, 4])
		expect(board_widths(texts)).toStrictEqual([4, 8, 4])
	})
})

describe('run_board_web_widths — compound graphemes in a terminal', () => {
	it.each([
		['a ZWJ family', FAMILY],
		['a skin tone', '👍🏽'],
		['a keycap', `1${VS16}⃣`],
		['a flag', '🇯🇵'],
	])('draws %s as one grapheme of the board’s width', async (_name, glyph) => {
		const cells = await measured([glyph, `${glyph}x`])

		expect(cells).toStrictEqual([run_board_fit.width_of(glyph), run_board_fit.width_of(glyph) + 1])
	})

	it('joins combining marks to the letter before them', async () => {
		const texts = [`e${COMBINING_ACUTE}`, `e${COMBINING_ACUTE}${COMBINING_ACUTE}x`]

		expect(await measured(texts)).toStrictEqual([1, 2])
		expect(board_widths(texts)).toStrictEqual([1, 2])
	})

	it('gives a zero-width joiner between letters no cell', async () => {
		const texts = [`a${ZWJ}b`, `🐛${ZWJ}x`]

		expect(await measured(texts)).toStrictEqual([2, 3])
		expect(board_widths(texts)).toStrictEqual([2, 3])
	})

	// xterm.js gives every code point it does not join a cell, and joins nothing to the start of a line
	// or across an escape sequence: a zero-width code point there takes one cell under any provider,
	// Unicode 11's included. No board source draws one there; an Issue title may start with one.
	it('gives a zero-width code point a line starts with one cell where the board counts none — a known limit', async () => {
		const texts = [`${ZWJ}a`, `${COMBINING_ACUTE}a`]

		expect(await measured(texts)).toStrictEqual([2, 2])
		expect(board_widths(texts)).toStrictEqual([1, 1])
	})
})

function rendered_lines(): Array<string> {
	const reason = { icon: run_board_labels.WAIT_ICONS.usage_limit, value: '10-25 16:30' }
	const limited: BoardRow = { ...row(HELD), reason }
	const titled: BoardRow = { ...row(TITLED), title: `Tie the ${KNOT} with ${FAMILY}` }
	const layout = {
		...EMPTY_LAYOUT,
		queued: [limited, titled].map((entry) => ({ kind: 'row', row: entry }) as const),
		unreached: [row(WAITING)],
	}

	return lines_of(header({ layout }))
}

function line_with(lines: ReadonlyArray<string>, text: string): string {
	const found = lines.find((line) => line.includes(text))

	expect(found).toBeDefined()

	return found ?? ''
}

describe('run_board_web_widths — whole lines in a terminal', () => {
	it('lays the waiting heading, a usage-limit row and a title of newer emoji out as the board counts', async () => {
		const lines = rendered_lines()
		const { WAITING_HEADING_ICON } = run_board_heading_icons
		const drawn = [
			line_with(lines, `${WAITING_HEADING_ICON} waiting`),
			line_with(lines, run_board_labels.WAIT_ICONS.usage_limit),
			line_with(lines, KNOT),
		]

		expect(await measured(drawn)).toStrictEqual(board_widths(drawn))
	})

	it('lays a line of mixed graphemes out in the columns the board counts', async () => {
		const line = `  9201 🔺 🐛 Fix ${KNOT} and ${FAMILY} in 漢字 ｶﾅ e${COMBINING_ACUTE} 🇯🇵 ❤${VS16} — done`

		expect(await measured([line])).toStrictEqual(board_widths([line]))
	})

	// A text-style selector after an emoji drawn wide: the board counts the hourglass one cell, the
	// terminal keeps the two it gave the hourglass, as xterm.js never narrows a grapheme it placed. No
	// board source draws one; an Issue title may.
	it('keeps a text-style (VS15) emoji two cells where the board counts one — the accepted limit', async () => {
		const glyph = `⌛${VS15}`

		expect(await measured([glyph])).toStrictEqual([2])
		expect(run_board_fit.width_of(glyph)).toBe(1)
	})
})

describe('run_board_web_widths — the table of longer graphemes at its cap', () => {
	it('keeps the first 10,000 distinct longer graphemes, each with a state of its own', async () => {
		const provider = await fresh_provider()
		const kept = Array.from({ length: KEPT }, (_unused, index) => marked(provider, index))

		expect(new Set(kept.map(({ state }) => state)).size).toBe(KEPT)
		expect(kept.every(({ is_joined, width }) => is_joined && width === 2)).toBe(true)
	})

	it('joins the 10,001st at the width of the code point before it, with no state, never throwing', async () => {
		const provider = await fresh_provider()

		for (let index = 0; index < KEPT; index += 1) marked(provider, index)

		expect(marked(provider, KEPT)).toStrictEqual({ is_joined: true, width: 2, state: 0 })
		expect(marked(provider, 0).state).toBeGreaterThan(0)
	})

	it('joins nothing more to a grapheme past the cap: the next mark joins without widening', async () => {
		const provider = await fresh_provider()

		for (let index = 0; index < KEPT; index += 1) marked(provider, index)
		const past = provider.charProperties(
			COMBINING_ACUTE.codePointAt(0) ?? 0,
			provider.charProperties(FIRST_IDEOGRAPH + KEPT, 0),
		)
		const mark = properties_in(provider.charProperties(COMBINING_ACUTE.codePointAt(0) ?? 0, past))

		expect(mark).toStrictEqual({ is_joined: true, width: 2, state: 0 })
	})
})
