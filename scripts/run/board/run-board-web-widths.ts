import type { IUnicodeHandling, IUnicodeVersionProvider } from '@xterm/xterm'
import string_width from 'string-width'

// The cells a served board's xterm.js gives each character, taken from the board's own measure
// (`string-width`, grapheme by grapheme, as `run-board-cells-ansi.ts` places them), so the browser lays a
// line out in the columns the board counted. xterm.js's Unicode 11 table counts an emoji newer than
// Unicode 11 (U+1FAA2 KNOT, say, in an Issue title) one cell where the board counts two, and a compound
// emoji (a ZWJ sequence, a skin tone) one cell a code point, which shifted the rest of its line. The
// board's own glyphs are the same width in both (`run-board-glyph-widths.test.ts`).
//
// xterm.js asks a width provider one code point at a time, handing back the properties it gave the code
// point before (`charProperties`). Those properties carry, beside the width and whether the code point
// joins the one before, a 24-bit state: here the grapheme it closes, so the next code point is joined to
// it where `Intl.Segmenter` — the board's own segmenter — reads both as one grapheme, and the grapheme
// then takes the board's width of the whole. A grapheme of one code point is its code point plus one; a
// longer one an index into `GRAPHEMES`. A code point of no width that starts a grapheme of its own joins
// the one before, as Unicode 11's provider does: xterm.js gives every code point it does not join a cell.
// A grapheme never narrows once drawn (xterm.js keeps the cells it gave it), so a text-style selector
// (VS15) after a wide emoji leaves it two cells wide.

const VERSION = 'josh-run-board'
const SEGMENTER = new Intl.Segmenter()
// The fields of xterm.js's character properties (`UnicodeService.createPropertyValue`), from the
// lowest: the join flag (one bit), the width (two) and the state (24) — kept in arithmetic, so the
// weight of each field is the size of the fields below it.
const JOIN_FLAG = 1
const WIDTH_WEIGHT = 2
const WIDTH_SPAN = 4
const STATE_WEIGHT = 8
const STATE_SPAN = 0x1_00_00_00
// The widest a grapheme is given: the width field holds no more.
const WIDEST = WIDTH_SPAN - 1
// A code point's own cells, by the board's width of it, past the last counted as the last.
const WIDE = 2
const WIDTHS: ReadonlyArray<Width> = [0, 1, WIDE]
// The states of a longer grapheme start past every code point's.
const GRAPHEME_STATE = 0x11_00_01
// The longer graphemes kept; one past them is drawn as Unicode 11 would, joining nothing more.
const GRAPHEMES_KEPT = 10_000
// The widths measured so far, and whether two texts side by side are one grapheme: a redraw writes
// nearly the same cells again, so each is measured once. Each is let go whole once it holds
// `MEASURES_KEPT`, as `run-board-fit-measure.ts` does its own.
const MEASURES_KEPT = 10_000
const widths = new Map<string, number>()
const joins = new Map<string, boolean>()
const PRINTABLE_ASCII_FIRST = 0x20
const PRINTABLE_ASCII_LAST = 0x7e
const UNKNOWN = 0

const graphemes: Array<string> = []
const grapheme_states = new Map<string, number>()

type Width = 0 | 1 | 2

function properties_of(state: number, width: number, is_joined: boolean): number {
	return (state % STATE_SPAN) * STATE_WEIGHT + width * WIDTH_WEIGHT + (is_joined ? JOIN_FLAG : 0)
}

function width_in(properties: number): number {
	return Math.floor(properties / WIDTH_WEIGHT) % WIDTH_SPAN
}

function state_in(properties: number): number {
	return Math.floor(properties / STATE_WEIGHT)
}

// The grapheme a code point's properties close; `undefined` where none is known.
function grapheme_in(properties: number): string | undefined {
	const state = state_in(properties)

	if (state === UNKNOWN) return undefined
	if (state < GRAPHEME_STATE) return String.fromCodePoint(state - 1)

	return graphemes[state - GRAPHEME_STATE]
}

// A longer grapheme's state, kept the first time it is drawn.
function state_of_grapheme(grapheme: string): number {
	const known = grapheme_states.get(grapheme)

	if (known !== undefined) return known
	if (graphemes.length >= GRAPHEMES_KEPT) return UNKNOWN
	const state = GRAPHEME_STATE + graphemes.length

	graphemes.push(grapheme)
	grapheme_states.set(grapheme, state)

	return state
}

function remembered<Value extends boolean | number>(
	known: Map<string, Value>,
	text: string,
	measure: (text: string) => Value,
): Value {
	const before = known.get(text)

	if (before !== undefined) return before
	if (known.size >= MEASURES_KEPT) known.clear()
	const value = measure(text)

	known.set(text, value)

	return value
}

function fits_one_grapheme(text: string): boolean {
	const [first] = SEGMENTER.segment(text)

	return first?.segment.length === text.length
}

function is_one_grapheme(text: string): boolean {
	return remembered(joins, text, fits_one_grapheme)
}

// The board's width of a grapheme.
function width_of(grapheme: string): number {
	return remembered(widths, grapheme, string_width)
}

// A code point's cells alone: the board's width of it as a grapheme of its own.
function width_alone(code_point: number): Width {
	const width = width_of(String.fromCodePoint(code_point))

	return WIDTHS[Math.min(width, WIDTHS.length - 1)] ?? 0
}

function is_printable_ascii(code_point: number): boolean {
	return code_point >= PRINTABLE_ASCII_FIRST && code_point <= PRINTABLE_ASCII_LAST
}

// The code point joined to the grapheme before it, which then takes the board's width of the whole.
function joined(grapheme: string, preceding: number): number {
	const width = Math.max(width_in(preceding), Math.min(WIDEST, width_of(grapheme)))

	return properties_of(state_of_grapheme(grapheme), width, true)
}

// A code point the grapheme before it does not take: a grapheme of its own, or — where it has no width
// — joined to the one before without widening it.
function apart(code_point: number, preceding: number): number {
	const width = is_printable_ascii(code_point) ? 1 : width_alone(code_point)

	if (width === 0 && width_in(preceding) > 0) {
		return properties_of(state_in(preceding), width_in(preceding), true)
	}

	return properties_of(code_point + 1, width, false)
}

function char_properties(code_point: number, preceding: number): number {
	const before = preceding === 0 ? undefined : grapheme_in(preceding)
	const grapheme = `${before ?? ''}${String.fromCodePoint(code_point)}`

	if (before !== undefined && is_one_grapheme(grapheme)) return joined(grapheme, preceding)

	return apart(code_point, preceding)
}

const PROVIDER: IUnicodeVersionProvider = {
	version: VERSION,
	wcwidth: width_alone,
	charProperties: char_properties,
}

// The board's measure made the one `terminal` lays its cells out by.
function register(unicode: Pick<IUnicodeHandling, 'activeVersion' | 'register'>): void {
	unicode.register(PROVIDER)
	unicode.activeVersion = VERSION
}

const run_board_web_widths = { PROVIDER, register }

export { run_board_web_widths }
