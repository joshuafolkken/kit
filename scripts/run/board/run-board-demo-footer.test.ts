import { stripVTControlCharacters } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_control_characters } from './run-board-control-characters'
import { run_board_demo_footer } from './run-board-demo-footer'
import { run_board_faint } from './run-board-faint'
import { run_board_fit } from './run-board-fit'
import { run_board_hit } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_theme_events } from './theme/run-board-theme-events'
import { run_board_theme_layer } from './theme/run-board-theme-layer'
import { run_board_theme_layer_fixture } from './theme/run-board-theme-layer-fixture'
import { run_board_theme_run, type ThemeRun, type ThemeValue } from './theme/run-board-theme-run'

const { ESC } = run_board_control_characters

// Demo mode's footer: the work picked and what plays on it on one row, every key on the rows after it —
// the works' on one, the rest on the next — those two lit, kept within the pane's width.

const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const KEYS_ROWS = [
	'  KEYS  0 none   1 wopr   2 trace   3 flux   4 snake   5 skynet   6 rk800',
	'        S IDLE   A PROGRESS   D ROW   W NOTICE   Q OPENING   E ENDING   F SMOOTH   C FPS 125 60 20   / EXIT',
]
// The switches lit while they are on: smoothness, and the frame ceiling in force among its stops.
const SWITCHES_LIT = ['F SMOOTH', '125']
const ITEMS = KEYS_ROWS.flatMap((row) => row.trim().split(/ {2,}/u)).filter(
	(item) => item !== 'KEYS',
)
const LIT = new RegExp(String.raw`${ESC}\[38;2;255;214;10m([^${ESC}]*)`, 'gu')
const NARROW = 40
const TINY = 5
const NOW_MS = 20_000
const PANE_COLUMNS = 80
const IDLE_TITLE = '[S] IDLE'
const IDLE_ITEM = 'S IDLE'

afterEach(() => {
	vi.unstubAllEnvs()
})

// A run in demo mode showing `value`.
function demo_run(value: ThemeValue): ThemeRun {
	const run = run_board_theme_run.run_of(value, () => undefined)

	run_board_theme_run.enter_demo(run)

	return run
}

function plain_rows(value: ThemeValue, columns?: number): Array<string> {
	const rows = run_board_demo_footer.rows_of(demo_run(value), columns) ?? []

	return rows.map((row) => stripVTControlCharacters(row))
}

// Every text the keys rows of `run` draw lit.
function lit_in(run: ThemeRun, columns?: number): Array<string> {
	const rows = run_board_demo_footer.rows_of(run, columns) ?? []

	return Array.from(rows.join('\n').matchAll(LIT), (match) => match[1] ?? '')
}

// joshuafolkken/kit#9200: the stat row under the keys, faint, given up first in a pane too short for it.
describe('run_board_demo_footer.with_stat', () => {
	const STAT = '62 fps · 27 drawn · frame 0.5 ms (max 5.0)'
	const rows = run_board_demo_footer.rows_of(demo_run('')) ?? []

	it('ends on the stat row, faint, where no pane is read', () => {
		const shown = run_board_demo_footer.with_stat(rows, STAT)

		expect(shown.at(-1)).toBe(run_board_faint.faint(`  ${STAT}`))
		expect(shown.slice(0, -1)).toStrictEqual(rows)
	})

	it('ends on the keys without the stat row', () => {
		expect(plain_rows('').at(-1)).toBe(KEYS_ROWS[1])
	})

	it('cuts the stat row to a narrow pane', () => {
		const shown = run_board_demo_footer.with_stat(rows, STAT, {
			rows: rows.length + 1,
			columns: TINY,
		})

		expect(run_board_fit.width_of(shown.at(-1) ?? '')).toBe(TINY)
	})

	it.each([rows.length, rows.length - 1])(
		'gives the stat row up in a pane of %i rows, keeping the title and keys',
		(pane_rows) => {
			const size = { rows: pane_rows, columns: Infinity }

			expect(run_board_demo_footer.with_stat(rows, STAT, size)).toStrictEqual(rows)
		},
	)

	it('keeps the stat row in a pane with a row past the footer', () => {
		const size = { rows: rows.length + 1, columns: Infinity }

		expect(run_board_demo_footer.with_stat(rows, STAT, size)).toHaveLength(rows.length + 1)
	})
})

// A run in demo mode with the fixture's theme built over the base, so what plays is read off it.
function built_demo(): ThemeRun {
	const run = ticking_run(0)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), NOW_MS)
	run_board_theme_run.enter_demo(run)

	return run
}

// `run`'s demo timeline set to the demo's `key` event, its play not over yet.
function playing(run: ThemeRun, key: 'n' | 'p' | 'r'): ThemeRun {
	if (run.demo !== undefined) {
		run.demo.timeline = run_board_theme_events.demo_timeline(key, 'row', 0)
	}

	return run
}

function title_of(run: ThemeRun): string {
	return stripVTControlCharacters(run_board_demo_footer.rows_of(run)?.[1] ?? '')
}

describe('run_board_demo_footer.rows_of', () => {
	it('draws no row outside demo mode', () => {
		const run = run_board_theme_run.run_of('trace', () => undefined)

		expect(run_board_demo_footer.rows_of(run)).toBeUndefined()
		expect(run_board_demo_footer.rows_of(undefined)).toBeUndefined()
	})

	it('names the work picked and IDLE under a blank row, then the keys in two groups of rows', () => {
		expect(plain_rows('trace')).toStrictEqual(['', `  [2] trace - ${IDLE_TITLE}`, ...KEYS_ROWS])
	})

	it('names the Detroit board rk800, its key 6, in the title and the keys', () => {
		expect(plain_rows('rk800')).toStrictEqual(['', `  [6] rk800 - ${IDLE_TITLE}`, ...KEYS_ROWS])
		expect(KEYS_ROWS[0]).toContain('   6 rk800')
	})

	it('names no theme as none, its key 0', () => {
		expect(plain_rows('')).toStrictEqual(['', `  [0] none - ${IDLE_TITLE}`, ...KEYS_ROWS])
	})

	it('lights the picked work’s key and name and IDLE, moving with the pick', () => {
		vi.stubEnv('FORCE_COLOR', '3')

		expect(
			['', 'trace', 'rk800'].map((value) => lit_in(demo_run(value as ThemeValue))),
		).toStrictEqual([
			['0 none', IDLE_ITEM, ...SWITCHES_LIT],
			['2 trace', IDLE_ITEM, ...SWITCHES_LIT],
			['6 rk800', IDLE_ITEM, ...SWITCHES_LIT],
		])
	})
})

describe('run_board_demo_footer.rows_of on the codec board', () => {
	it('draws every board’s keys and the sound demo’s key before the exit', () => {
		const [works = '', rest = ''] = KEYS_ROWS

		expect(plain_rows('codec')).toStrictEqual([
			'',
			`  [4] snake - ${IDLE_TITLE}`,
			works,
			rest.replace('   / EXIT', '   V SOUND   / EXIT'),
		])
		expect(plain_rows('wopr').join('\n')).not.toContain('SOUND')
	})
})

describe('run_board_demo_footer.rows_of naming what plays', () => {
	it('names and lights the event demo mode plays while its play is not over', () => {
		vi.stubEnv('FORCE_COLOR', '3')
		const run = playing(built_demo(), 'p')

		const titles = (['r', 'n'] as const).map((key) => title_of(playing(built_demo(), key)))

		expect(title_of(run)).toBe('  [1] wopr - [A] PROGRESS')
		expect(lit_in(run)).toStrictEqual(['1 wopr', 'A PROGRESS', ...SWITCHES_LIT])
		expect(titles).toStrictEqual(['  [1] wopr - [D] ROW', '  [1] wopr - [W] NOTICE'])
	})

	it('names IDLE once the theme’s frame said the event’s play is over', () => {
		const run = playing(built_demo(), 'n')

		run_board_theme_run.demo_over(run)

		expect(title_of(run)).toBe(`  [1] wopr - ${IDLE_TITLE}`)
	})

	it('names the part playing over the event', () => {
		const run = playing(built_demo(), 'n')

		run_board_theme_run.play_part(run, 'ending', NOW_MS, true)
		expect(title_of(run)).toBe('  [1] wopr - [E] ENDING')
		run_board_theme_run.play_part(run, 'opening', NOW_MS, true)
		expect(title_of(run)).toBe('  [1] wopr - [Q] OPENING')
	})

	it('names IDLE wherever no theme is built over the board, whatever plays', () => {
		const run = playing(demo_run('trace'), 'p')

		run_board_theme_run.play_part(run, 'ending', NOW_MS, true)

		expect(title_of(run)).toBe(`  [2] trace - ${IDLE_TITLE}`)
	})
})

describe('run_board_demo_footer.rows_of in a narrow pane', () => {
	it('wraps the keys, each key and its name whole, under the first key', () => {
		const keys = plain_rows('trace', NARROW).slice(2)
		const items = keys.flatMap((row) => row.trim().split(/ {2,}/u))

		expect(keys.length).toBeGreaterThan(1)
		expect(items).toStrictEqual(['KEYS', ...ITEMS])
		expect(keys.slice(1).every((row) => row.startsWith(' '.repeat('  KEYS  '.length)))).toBe(true)
		expect(keys.every((row) => run_board_fit.width_of(row) <= NARROW)).toBe(true)
	})

	it('starts what a key plays on a row of its own, no letter picking a work of kit’s own', () => {
		const keys = plain_rows('trace', PANE_COLUMNS).slice(2)

		expect(keys.map((row) => row.trim().split(/ {2,}/u, 1)[0])).toStrictEqual([
			'KEYS',
			IDLE_ITEM,
			'C FPS 125 60 20',
		])
	})

	it('keeps the picked work lit on the row the wrap puts it on', () => {
		vi.stubEnv('FORCE_COLOR', '3')

		expect(lit_in(demo_run('rk800'), NARROW)).toStrictEqual(['6 rk800', IDLE_ITEM, ...SWITCHES_LIT])
	})

	it('cuts a row wider than the pane, so none takes two of its rows', () => {
		const rows = run_board_demo_footer.rows_of(demo_run('skynet'), TINY) ?? []

		expect(rows.length).toBeGreaterThan(2)
		expect(rows.every((row) => run_board_fit.height_of(row, TINY) === 1)).toBe(true)
	})
})

describe('run_board_demo_footer.rows_of clickable', () => {
	// A letter's work is named by its key in capitals, and typed in lower case.
	// Colors on, so a row ending on a lit key still draws as the plain one, no empty faint span after it.
	it.each([PANE_COLUMNS, NARROW])('acts on each key as typed at %i columns', (columns) => {
		vi.stubEnv('FORCE_COLOR', '3')
		const run = demo_run('trace')
		const rows = run_board_demo_footer.rows_of(run, columns, true) ?? []
		const starts = rows.map((_, index) => index + 1)

		expect(run_board_hit.hits_in(rows, starts).map((hit) => hit.action)).toStrictEqual(
			ITEMS.map((item) => item.charAt(0).toLowerCase()),
		)
		expect(rows.map((row) => run_board_hit_mark.unmarked(row))).toStrictEqual(
			run_board_demo_footer.rows_of(run, columns),
		)
	})
})
