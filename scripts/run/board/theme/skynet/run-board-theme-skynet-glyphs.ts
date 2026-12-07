import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'

// The large letters of the TERMINATOR theme's opening (`run-board-theme-skynet-reroute.ts`): a
// capital face three rows high for the words the reboot types, REROUTE and ALTERNATE POWER (the film's
// wide bold capitals, YouTube D8kezWRetKA from 9.2 s; drawn in half blocks, the face is ours). Only the
// letters those words need are drawn.

const { code_points } = run_board_theme_host_grid

type Glyph = readonly [string, string, string]

// Five half-block rows: the letters' top on the first row's upper half, their foot on the last row's
// upper half.
const LETTERS: Readonly<Record<string, Glyph>> = {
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
}
// The space between words, and any letter the face does not draw.
const BLANK: Glyph = ['  ', '  ', '  ']

// The square after the last letter, as tall as the letters and about as wide (value chosen: the
// film's cyan square is about one cap height).
const BIG_CURSOR: Glyph = ['████', '████', '▀▀▀▀']
const GLYPH_ROWS = 3
// One blank column between letters.
const GAP = 1

function glyph_of(letter: string): Glyph {
	return LETTERS[letter] ?? BLANK
}

// The columns `text` takes in the large face, its gaps included.
function big_width(text: string): number {
	const letters = code_points(text)
	const widths = letters.map((letter) => code_points(glyph_of(letter)[0]).length)

	return widths.reduce((sum, width) => sum + width, 0) + Math.max(0, letters.length - 1) * GAP
}

// `text` in the large face: its three rows, the letters one column apart.
function big_rows(text: string): Array<string> {
	const glyphs = code_points(text).map((letter) => glyph_of(letter))

	return Array.from({ length: GLYPH_ROWS }, (_, row) =>
		glyphs.map((glyph) => glyph[row]).join(' '.repeat(GAP)),
	)
}

const run_board_theme_skynet_glyphs = { BIG_CURSOR, GAP, GLYPH_ROWS, big_rows, big_width }

export { run_board_theme_skynet_glyphs }
