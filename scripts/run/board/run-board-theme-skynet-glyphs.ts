// The large letters of the TERMINATOR theme's opening (`run-board-theme-skynet-reroute.ts`): a
// capital face three rows high for the words the reboot types, REROUTE and ALTERNATE POWER (the film's
// wide bold capitals, YouTube D8kezWRetKA from 9.2 s; drawn in characters, the face is ours). Only the
// letters those words need are drawn. A terminal draws no true curve, so the face comes in two looks
// for the user to compare: heavy half blocks and thin line characters.

// The look the opening draws: 'heavy' (blocks, bold like the film's) or 'thin' (line characters).
const GLYPH_LOOK: GlyphLook = 'heavy'

type GlyphLook = 'heavy' | 'thin'
type Glyph = readonly [string, string, string]

// Five half-block rows: the letters' top on the first row's upper half, their foot on the last row's
// upper half.
const HEAVY: Readonly<Record<string, Glyph>> = {
	A: ['█▀█', '█▀█', '▀ ▀'],
	E: ['█▀▀', '█▀▀', '▀▀▀'],
	L: ['█  ', '█  ', '▀▀▀'],
	N: ['█▄ █', '█ ▀█', '▀  ▀'],
	O: ['█▀█', '█ █', '▀▀▀'],
	P: ['█▀█', '█▀▀', '▀  '],
	R: ['█▀█', '█▀▄', '▀ ▀'],
	T: ['▀█▀', ' █ ', ' ▀ '],
	U: ['█ █', '█ █', '▀▀▀'],
	W: ['█   █', '█ █ █', ' ▀ ▀ '],
	' ': ['  ', '  ', '  '],
}

// The same letters in line characters, each as wide as its heavy form.
const THIN: Readonly<Record<string, Glyph>> = {
	A: ['┌─┐', '├─┤', '╵ ╵'],
	E: ['┌──', '├─ ', '└──'],
	L: ['╷  ', '│  ', '└──'],
	N: ['╷╲ ╷', '│ ╲│', '╵  ╵'],
	O: ['┌─┐', '│ │', '└─┘'],
	P: ['┌─┐', '├─┘', '╵  '],
	R: ['┌─┐', '├─┘', '╵ ╲'],
	T: ['─┬─', ' │ ', ' ╵ '],
	U: ['╷ ╷', '│ │', '└─┘'],
	W: ['╷   ╷', '│ ╷ │', '└─┴─┘'],
	' ': ['  ', '  ', '  '],
}

// The square after the last letter, as tall as the heavy letters and about as wide (value chosen: the
// film's cyan square is about one cap height).
const BIG_CURSOR: Glyph = ['████', '████', '▀▀▀▀']
const GLYPH_ROWS = 3
// One blank column between letters.
const GAP = 1
const FACES: Readonly<Record<GlyphLook, Readonly<Record<string, Glyph>>>> = {
	heavy: HEAVY,
	thin: THIN,
}

function glyph_of(letter: string): Glyph {
	return FACES[GLYPH_LOOK][letter] ?? HEAVY[' '] ?? ['', '', '']
}

// The columns `text` takes in the large face, its gaps included.
function big_width(text: string): number {
	const letters = [...text]
	const widths = letters.map((letter) => [...glyph_of(letter)[0]].length)

	return widths.reduce((sum, width) => sum + width, 0) + Math.max(0, letters.length - 1) * GAP
}

// `text` in the large face: its three rows, the letters one column apart.
function big_rows(text: string): Array<string> {
	const glyphs = Array.from(text, (letter) => glyph_of(letter))

	return Array.from({ length: GLYPH_ROWS }, (_, row) =>
		glyphs.map((glyph) => glyph[row]).join(' '.repeat(GAP)),
	)
}

const run_board_theme_skynet_glyphs = { BIG_CURSOR, GAP, GLYPH_ROWS, big_rows, big_width }

export { run_board_theme_skynet_glyphs }
