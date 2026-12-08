import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import type {
	ThemeColors,
	ThemeModule,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_isac_data } from '#scripts/run/board/theme/isac/run-board-theme-isac-data'
import type { ThemeAddon } from './run-board-theme-addon-api'

// A test-only theme add-on: the smallest `ADDON` that fits the contract, for the tests of how kit checks,
// loads and tests an add-on. It borrows isac's sounds and opening pace and draws nothing over the base
// board. A real add-on lives in its own package (`josh-theme-ghost`).

const { ISAC } = run_board_sound_palettes_extra
const NAME = 'josh-fixture'
const INK = '200;200;200'
const COLORS: ThemeColors = {
	body: INK,
	hi: INK,
	notice: INK,
	ok: INK,
	red: INK,
	rule: INK,
	type: INK,
	warn: INK,
}

function draw(): void {
	// The base board alone: the fixture paints nothing over it.
}

// The fixture's theme: its colors over the base board.
function theme(): ThemeModule {
	return { name: 'FIXTURE', board: NAME, colors: COLORS, draw }
}

const ADDON: ThemeAddon<'fixture'> = {
	api: 1,
	value: 'fixture',
	aliases: ['fixture-alias'],
	def: {
		name: NAME,
		intro: { line: 'FIXTURE', letter_ms: run_board_theme_isac_data.OPEN.letter_ms },
		sound: { palette: ISAC, letter: ISAC.row.start, end: ISAC.row.end },
	},
	factory: theme,
}

const run_board_theme_addon_fixture = { ADDON }

export { run_board_theme_addon_fixture }
