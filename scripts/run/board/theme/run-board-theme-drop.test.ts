import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_drop } from './run-board-theme-drop'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_run, type ThemeRun } from './run-board-theme-run'
import { run_board_theme_stress_fixture, type StressBoard } from './run-board-theme-stress-fixture'

// A live board whose theme throws as it is built or drawn drops to no theme and keeps running, the
// throw warned of once; a test's run, unguarded, lets the throw through.

const { theme_layer } = run_board_theme_layer
const BOARD: StressBoard = {
	columns: 200,
	rows: 50,
	edge: 118,
	px: 69,
	lanes: 3,
	panel_rows: 7,
	shape: { folded: [], is_stopped: false },
}
const ORIGIN_MS = 10_000
const AT_MS = 11_000
const BROKEN = 'broken theme'
const VALUE = 'rk800'

function throwing(): never {
	throw new Error(BROKEN)
}

// A run showing rk800 past its opening, its factory throwing where `is_broken`.
function run_with(is_broken: boolean): ThemeRun {
	const run = run_board_theme_run.run_of(VALUE, (value) =>
		is_broken ? throwing : run_board_theme_registry.factory_of(value),
	)

	run.origin_ms = ORIGIN_MS
	run.part = undefined

	return run
}

// One frame of `run` drawn over the board.
function draw(run: ThemeRun): void {
	const { cells, view } = run_board_theme_stress_fixture.stress_board(BOARD)

	theme_layer(run, view).draw(cells, AT_MS)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_theme_drop.guarded', () => {
	it('drops a run whose theme throws to no theme, warning once', () => {
		const warn = vi.spyOn(console, 'warn').mockReturnValue()
		const run = run_board_theme_drop.guarded(run_with(true))

		draw(run)
		run.value = VALUE
		draw(run)

		expect(run.value).toBe('')
		expect(run.built).toBeUndefined()
		expect(warn.mock.calls).toStrictEqual([
			[`run:board: theme "${VALUE}" threw while drawing (${BROKEN}); the board shows no theme`],
		])
	})

	it('lets a throw through a run it did not guard', () => {
		expect(() => {
			draw(run_with(true))
		}).toThrow(BROKEN)
	})

	it('keeps a run whose theme draws', () => {
		const run = run_board_theme_drop.guarded(run_with(false))

		draw(run)

		expect(run.value).toBe(VALUE)
	})
})
