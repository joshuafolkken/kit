import { describe, expect, it } from 'vitest'
import { run_board_cells } from './run-board-cells'
import { run_board_theme_events } from './run-board-theme-events'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_run, type ThemeValue } from './run-board-theme-run'
import { run_board_theme_style_memo } from './run-board-theme-style-memo'

// A theme frame works out each style once, not once per cell: the style work of a whole-screen frame
// is counted (never timed, which flakes under load), and a frame drawn again works out none.

const { kept, looked, made, memo_of, LIMIT } = run_board_theme_style_memo
const { VIEW, base_canvas } = run_board_theme_layer_fixture
const SIZE = { rows: 50, columns: 160 }
const ORIGIN_MS = 10_000
const TICK_MS = 50
const FRAMES = 40
// Below the 8,000 cells of ONE 50×160 frame over all forty: the styles a theme draws with, and its
// washes (skynet's wash shades make the most, about 1,600).
const MOST_STYLE_WORK = 4000
const THEMES: ReadonlyArray<ThemeValue> = ['wopr', 'rk800', 'skynet', 'trace']
// One and a half lookups a cell over all forty frames: a theme whose wash shades every cell (skynet)
// steps each cell's wash, about one lookup a cell; a frame that looked a cell's role, wash and id up
// for every cell would make three or more.
const MOST_LOOKUPS = (SIZE.rows * SIZE.columns * FRAMES * 3) / 2

// The style work of drawing `FRAMES` frames of `layer`, by `count`.
function drawn_work(
	layer: ReturnType<typeof run_board_theme_layer.theme_layer>,
	count: () => number = made,
): number {
	const before = count()

	for (let index = 0; index < FRAMES; index += 1) {
		layer.draw(base_canvas(SIZE), ORIGIN_MS + index * TICK_MS)
	}

	return count() - before
}

// A fresh layer of `theme` on its NOTICE.
function notice_layer(theme: ThemeValue): ReturnType<typeof run_board_theme_layer.theme_layer> {
	const run = run_board_theme_run.run_of(theme, run_board_theme_registry.factory_of)

	run.origin_ms = ORIGIN_MS
	run.part = undefined
	run_board_theme_run.enter_demo(run)

	if (run.demo !== undefined) {
		run.demo.timeline = run_board_theme_events.demo_timeline('n', 'row', 0)
	}

	return run_board_theme_layer.theme_layer(run, VIEW)
}

// The style work of `FRAMES` frames of `theme` on its NOTICE, then of the same frames drawn again.
function style_work(theme: ThemeValue): { first: number; again: number } {
	const layer = notice_layer(theme)

	return { first: drawn_work(layer), again: drawn_work(layer) }
}

// A maker of `key`'s value that notes each call in `calls`.
function maker(calls: Array<string>, key: string): () => number {
	return () => {
		calls.push(key)

		return calls.length
	}
}

describe('run_board_theme_style_memo in a theme frame', () => {
	it.each(THEMES)('works each style out once over a whole-screen NOTICE (%s)', (theme) => {
		const { first, again } = style_work(theme)

		expect(first).toBeLessThan(MOST_STYLE_WORK)
		expect(again).toBe(0)
	})

	// A cell beside one of the same style and wash takes its id with no lookup
	// (`run-board-theme-host-cells.ts` → `styles_of`), so the frames look up far fewer styles than they
	// have cells.
	it.each(THEMES)('looks up fewer styles than a frame has cells (%s)', (theme) => {
		const layer = notice_layer(theme)

		drawn_work(layer, looked)

		expect(drawn_work(layer, looked)).toBeLessThan(MOST_LOOKUPS)
	})

	it('draws the same cells as a canvas of the same size', () => {
		expect(run_board_cells.cells_of(SIZE).chars).toHaveLength(SIZE.rows * SIZE.columns)
	})
})

describe('run_board_theme_style_memo.kept', () => {
	it('makes a value once, and starts afresh past its limit', () => {
		const memo = memo_of<number>(2)
		const calls: Array<string> = []

		for (const key of ['a', 'a', 'b', 'c', 'a']) kept(memo, key, maker(calls, key))

		expect(calls).toStrictEqual(['a', 'b', 'c', 'a'])
		expect(memo.values.size).toBeLessThanOrEqual(2)
		expect(LIMIT).toBeGreaterThan(0)
	})
})
