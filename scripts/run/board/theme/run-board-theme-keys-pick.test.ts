import type { KeyInput } from '#scripts/run/board/run-board-keys'
import { describe, expect, it, vi } from 'vitest'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_keys } from './run-board-theme-keys'
import { run_board_theme_layer } from './run-board-theme-layer'
import { run_board_theme_layer_fixture } from './run-board-theme-layer-fixture'
import type { ThemeRun, ThemeValue } from './run-board-theme-run'

// joshuafolkken/kit#9182: a work picked from a served page's theme menu. In demo mode it switches by the
// work's own demo key and demo mode stays, saved once — leaving demo mode later saves it no second
// time; outside demo mode the board is its live self in the work picked, saved as a switch is.

const { VIEW, base_canvas, ticking_run } = run_board_theme_layer_fixture
const NOW_MS = 20_000

// What the page's buttons were handed, the themes saved and what the page was told it shows.
interface Menu {
	run: ThemeRun
	pick: (value: Theme | '') => void
	toggle: () => void
	saves: Array<ThemeValue>
	shown: Array<[ThemeValue, boolean]>
}

async function endless(): Promise<void> {
	await new Promise(() => undefined)
}

function controls_of(menu: Menu): KeyInput['controls'] {
	return {
		theme: (show) => {
			menu.pick = show
		},
		demo: (toggle) => {
			menu.toggle = toggle
		},
		shown: (theme, is_demo) => {
			menu.shown.push([theme, is_demo])
		},
	}
}

// A built wargames run whose keys a page's buttons work.
function menu_of(): Menu {
	const run = ticking_run(0)

	run_board_theme_layer.theme_layer(run, VIEW).draw(base_canvas(), NOW_MS)
	const menu: Menu = { run, pick: vi.fn(), toggle: vi.fn(), saves: [], shown: [] }
	const keys: KeyInput = {
		is_tty: true,
		raw: vi.fn(),
		listen: vi.fn(),
		close: vi.fn(),
		interrupt: vi.fn(),
		store: {
			load: () => new Set(),
			save: vi.fn(),
			save_theme: (value) => {
				menu.saves.push(value)
			},
		},
		controls: controls_of(menu),
	}

	run_board_theme_keys.read_theme_keys({ keys, now: () => NOW_MS, sleep: endless }, run)

	return menu
}

describe('run_board_theme_keys — a theme menu pick in demo mode', () => {
	it('switches the work and stays in demo mode, saving the pick at once', () => {
		const menu = menu_of()

		menu.toggle()
		menu.pick('flux')

		expect([menu.run.value, menu.run.demo === undefined]).toStrictEqual(['flux', false])
		expect(menu.saves).toStrictEqual(['flux'])
		expect(menu.shown.at(-1)).toStrictEqual(['flux', true])
	})

	it('saves the pick no second time as demo mode is left', () => {
		const menu = menu_of()

		menu.toggle()
		menu.pick('flux')
		menu.toggle()

		expect(menu.run.demo).toBeUndefined()
		expect(menu.saves).toStrictEqual(['flux'])
	})

	it('saves nothing for a pick of the work demo mode was entered in', () => {
		const menu = menu_of()

		menu.toggle()
		menu.pick('wopr')
		menu.toggle()

		expect(menu.saves).toStrictEqual([])
	})
})

describe('run_board_theme_keys — a theme menu pick outside demo mode', () => {
	it('shows the work live, out of demo mode, saved once', () => {
		const menu = menu_of()

		menu.pick('trace')

		expect([menu.run.value, menu.run.demo]).toStrictEqual(['trace', undefined])
		expect(menu.saves).toStrictEqual(['trace'])
	})
})
