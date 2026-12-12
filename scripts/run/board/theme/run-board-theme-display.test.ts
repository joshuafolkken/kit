import { run_board_header_names } from '#scripts/run/board/run-board-header-names'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ThemeAddon } from './addon/run-board-theme-addon-api'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_host_fixture } from './host/run-board-theme-host-fixture'
import type { ThemeModule } from './host/run-board-theme-host-types'
import { run_board_theme_rk800_data } from './rk800/run-board-theme-rk800-data'
import { run_board_theme } from './run-board-theme'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_display } from './run-board-theme-display'
import { run_board_theme_names } from './run-board-theme-names'

// A theme's development name (its value) and the display name it may register: the menu and the board's
// header both show the display name, else the value; `--theme` reads both.

const { addon_displays, board_name_of, display_of, inputs_with, named } = run_board_theme_display
const { THEMES } = run_board_theme_defs
const { DISPLAY_NAMES, THEME_ALIASES } = run_board_theme_names
const { HOST } = run_board_theme_host_fixture
const NO_ENVIRONMENT: NodeJS.ProcessEnv = {}
const SNAKE_BOARD = 'josh-snake'

const PROBE: ThemeModule = {
	name: 'PROBE',
	board: 'josh-probe',
	colors: {
		body: '1;1;1',
		hi: '1;1;1',
		notice: '1;1;1',
		ok: '1;1;1',
		red: '1;1;1',
		rule: '1;1;1',
		type: '1;1;1',
		warn: '1;1;1',
	},
	draw: () => undefined,
}

// The test-only add-on under `value`, with `aliases` and, where given, a display name.
function addon_of(value: string, aliases: Array<string>, display?: string): ThemeAddon {
	const { ADDON } = run_board_theme_addon_fixture
	const definition = display === undefined ? ADDON.def : { ...ADDON.def, display }

	return { ...ADDON, value, aliases, def: definition }
}

// The names `--theme` reads and the display names shown, for `addons` alone.
function joined_of(addons: ReadonlyArray<ThemeAddon>): {
	inputs: ReadonlyMap<string, string>
	displays: ReadonlyMap<string, string>
} {
	vi.spyOn(console, 'warn').mockReturnValue()
	const values = addons.map(({ value }) => value)
	const inputs = inputs_with(addons, new Map(), values)

	return { inputs, displays: new Map(addon_displays(addons, inputs)) }
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_theme_display.display_of', () => {
	it('shows codec as snake', () => {
		expect(display_of('codec')).toBe('snake')
	})

	it.each(THEMES.filter((theme) => !run_board_theme_display.DISPLAYS.has(theme)))(
		'shows %s, which registers no display name, as its value',
		(theme) => {
			expect(display_of(theme)).toBe(theme)
		},
	)
})

describe('run_board_theme_display.board_name_of', () => {
	it.each(THEMES)('names the %s board josh- and the name its menu shows', (theme) => {
		expect(board_name_of(theme)).toBe(`josh-${display_of(theme)}`)
	})

	it.each(THEMES)('is the name the header draws for %s', (theme) => {
		expect(run_board_header_names.board_name_of(theme)).toBe(board_name_of(theme))
	})

	it('names the codec board josh-snake', () => {
		expect(board_name_of('codec')).toBe(SNAKE_BOARD)
	})

	// rk800 draws its board's name inside its own scenes from its data: the name kit gives it.
	it('is the board name rk800’s data draws', () => {
		expect(run_board_theme_rk800_data.MODEL.board).toBe(board_name_of('rk800'))
	})
})

describe('run_board_theme_display.named', () => {
	it('names the board a factory builds after its value, over a name the theme gives', () => {
		expect(named(() => PROBE, 'codec')(HOST.api)).toStrictEqual({ ...PROBE, board: SNAKE_BOARD })
		expect(named(() => PROBE, 'wopr')(HOST.api).board).toBe('josh-wopr')
	})
})

// `--theme` and `JOSH_BOARD_THEME` read a display name and the value alike, as the value.
describe('run_board_theme.choose by display name', () => {
	it.each(['snake', 'codec'])('reads --theme %s as codec', (given) => {
		expect(run_board_theme.choose(['--theme', given], NO_ENVIRONMENT)?.theme).toBe('codec')
	})

	it('reads JOSH_BOARD_THEME=snake as codec', () => {
		const environment = { [run_board_theme.THEME_ENV]: 'snake' }

		expect(run_board_theme.choose([], environment)?.theme).toBe('codec')
	})
})

// An add-on's display name an earlier add-on's alias already holds is refused: the add-on shows its value,
// so the menu, the header and `--theme` agree.
describe('run_board_theme_display.addon_displays', () => {
	it('keeps a display name --theme reads as its add-on', () => {
		const { inputs, displays } = joined_of([addon_of('shown', [], 'own')])

		expect(displays.get('shown')).toBe('own')
		expect(inputs.get('own')).toBe('shown')
	})

	it('drops a display name an earlier add-on’s alias holds, --theme reading it as that add-on', () => {
		const { inputs, displays } = joined_of([
			addon_of('early', ['taken']),
			addon_of('late', [], 'taken'),
		])

		expect(displays.has('late')).toBe(false)
		expect(inputs.get('taken')).toBe('early')
	})
})

// A built-in display name is no other theme's value or alias, so `--theme` reads it as one theme alone.
describe('run_board_theme_names.DISPLAY_NAMES', () => {
	it.each([...DISPLAY_NAMES])(
		'keeps %s’s display name %s free of every other name',
		(value, display) => {
			expect(THEMES.filter((theme) => theme !== value)).not.toContain(display)
			expect(THEME_ALIASES.has(display)).toBe(false)
			expect([...DISPLAY_NAMES].filter(([, other]) => other === display)).toHaveLength(1)
		},
	)
})
