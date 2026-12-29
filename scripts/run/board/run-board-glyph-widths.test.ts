import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import xterm from '@xterm/headless'
import { describe, expect, it } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_fit } from './run-board-fit'
import { run_board_heading_icons } from './run-board-heading-icons'
import { run_board_labels } from './run-board-labels'
import { run_board_theme_glyph_table } from './theme/run-board-theme-glyph-table'

const { CSI } = run_board_control_characters

// Every glyph the board draws takes the same cells in the board's measure as in xterm.js's Unicode 11
// table — the table VS Code's terminal draws by, as older terminals' do. A glyph newer than Unicode 11
// (the knot of Unicode 13, the low battery of Unicode 14) took one cell there where the board counted two, so the rest of
// its line drew a column off. The glyphs: every one the board's sources hold, which
// `run-board-theme-glyphs.test.ts` ties to the glyph table, and the table's own.

const { Terminal: TERMINAL } = xterm
const BOARD = import.meta.dirname
const COLUMNS = 80
const ROWS = 2
// The cursor home and the line erased, so each glyph is measured from the first column.
const FROM_HOME = `${CSI}H${CSI}2K`
const SEGMENTER = new Intl.Segmenter()
// What a source holds that is no glyph drawn: ASCII, and the controls and spaces.
const NOT_A_GLYPH = /^[\p{ASCII}\p{Cc}\p{Zs}]+$/u
// The glyphs the board drew before it was guarded, newer than Unicode 11.
const KNOT = String.fromCodePoint(0x1_fa_a2)
const LOW_BATTERY = String.fromCodePoint(0x1_fa_ab)

type Emulator = InstanceType<typeof TERMINAL>

function source_glyphs(): Array<string> {
	const sources = readdirSync(BOARD, { recursive: true, encoding: 'utf8' }).filter(
		(name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
	)
	const texts = sources.map((name) => readFileSync(path.join(BOARD, name), 'utf8'))

	return texts.flatMap((text) => [...SEGMENTER.segment(text)].map(({ segment }) => segment))
}

function board_glyphs(): Array<string> {
	const { EMOJI, SYMBOLS } = run_board_theme_glyph_table
	const icons = [
		...Object.values(run_board_heading_icons),
		...Object.values(run_board_labels.WAIT_ICONS),
	]
	const glyphs = [...EMOJI.keys(), ...SYMBOLS.keys(), ...icons, ...source_glyphs()]

	return [...new Set(glyphs)].filter((glyph) => !NOT_A_GLYPH.test(glyph))
}

// A terminal laying its cells out by xterm.js's Unicode 11 table.
function unicode11_terminal(): Emulator {
	const terminal = new TERMINAL({ cols: COLUMNS, rows: ROWS, allowProposedApi: true })
	const addon = new Unicode11Addon()

	Reflect.apply(addon.activate, addon, [terminal])
	terminal.unicode.activeVersion = '11'

	return terminal
}

// The cells each glyph takes in `terminal`: the column its cursor stops at, written from the first.
async function cells_of(terminal: Emulator, glyphs: ReadonlyArray<string>): Promise<Array<number>> {
	const cells: Array<number> = []

	for (const glyph of glyphs) {
		terminal.write(`${FROM_HOME}${glyph}`, () => {
			cells.push(terminal.buffer.active.cursorX)
		})
	}

	await new Promise<void>((resolve) => {
		terminal.write('', resolve)
	})

	return cells
}

function code_points(glyph: string): string {
	return [...glyph]
		.map((char) => `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}`)
		.join(' ')
}

describe('the board glyphs widths', () => {
	it('gives every glyph the board draws the cells xterm.js Unicode 11 table gives it', async () => {
		const glyphs = board_glyphs()
		const terminal = unicode11_terminal()
		const cells = await cells_of(terminal, glyphs)
		const differing = glyphs
			.map((glyph, index) => ({ glyph, board: run_board_fit.width_of(glyph), xterm: cells[index] }))
			.filter(({ board, xterm: unicode11 }) => board !== unicode11)
			.map(
				({ glyph, board, xterm: unicode11 }) =>
					`${glyph} ${code_points(glyph)} board ${String(board)} xterm ${String(unicode11)}`,
			)

		terminal.dispose()
		expect(glyphs.length).toBeGreaterThan(run_board_theme_glyph_table.EMOJI.size)
		expect(differing).toStrictEqual([])
	})

	it('catches a glyph newer than Unicode 11, as the knot and the low battery were', async () => {
		const terminal = unicode11_terminal()
		const cells = await cells_of(terminal, [KNOT, LOW_BATTERY])

		terminal.dispose()
		expect(cells).toStrictEqual([1, 1])
		expect([KNOT, LOW_BATTERY].map((glyph) => run_board_fit.width_of(glyph))).toStrictEqual([2, 2])
	})
})
