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

const { kept, made, memo_of, LIMIT } = run_board_theme_style_memo
const { VIEW, base_canvas } = run_board_theme_layer_fixture
const SIZE = { rows: 50, columns: 160 }
const ORIGIN_MS = 10_000
const TICK_MS = 50
const FRAMES = 40
// Below the 8,000 cells of ONE 50×160 frame over all forty: the styles a theme draws with, and its
// washes (skynet's wash shades make the most, about 1,600).
const MOST_STYLE_WORK = 4000
const THEMES: ReadonlyArray<ThemeValue> = ['wopr', 'rk800', 'skynet', 'trace']

// The style work of drawing `FRAMES` frames of `layer`.
function drawn_work(layer: ReturnType<typeof run_board_theme_layer.theme_layer>): number {
	const before = made()

	for (let index = 0; index < FRAMES; index += 1) {
		layer.draw(base_canvas(SIZE), ORIGIN_MS + index * TICK_MS)
	}

	return made() - before
}

// The style work of `FRAMES` frames of `theme` on its NOTICE, then of the same frames drawn again.
function style_work(theme: ThemeValue): { first: number; again: number } {
	const run = run_board_theme_run.run_of(theme, run_board_theme_registry.factory_of)

	run.origin_ms = ORIGIN_MS
	run.part = undefined
	run_board_theme_run.enter_demo(run)

	if (run.demo !== undefined) {
		run.demo.timeline = run_board_theme_events.demo_timeline('n', 'row', 0)
	}

	const layer = run_board_theme_layer.theme_layer(run, VIEW)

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
