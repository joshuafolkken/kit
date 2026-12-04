import { run_board_cells } from './run-board-cells'
import type { TerminalSize } from './run-board-fit'
import type { PartAsk } from './run-board-sound-prepare-book'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_host_api } from './run-board-theme-host-api'
import { run_board_theme_host_frame } from './run-board-theme-host-frame'
import { run_board_theme_host_state } from './run-board-theme-host-state'
import { run_board_theme_layout, type LayoutView } from './run-board-theme-layout'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_roles } from './run-board-theme-roles'

// How long a theme's opening plays on a screen of a given size, known before the board's first frame,
// so a start's preparer is asked for the opening's sound with the theme's own (`run-board-live-sound.ts`
// → `trill_of`) and the start plays it. A part's length reads the theme's layout by the screen's rows
// and columns alone, never by the board drawn under it (`run-board-theme-opening-ms.test.ts` holds every
// theme to that), so the theme is built over a blank board of that size. Where a frame's opening is of
// another length after all, the frame asks for it, as any part of a new length is.

const { TICK_MS } = run_board_theme_host_state
// A board with nothing kit laid out on it.
const BLANK: LayoutView = { lamps: [], keyed: [], colons: [], spots: [] }

// The length of `theme`'s opening on a screen of `size`; none for a theme the board cannot draw.
function opening_ms(theme: Theme, size: TerminalSize): number | undefined {
	const factory = run_board_theme_registry.factory_of(theme)

	if (factory === undefined) return undefined
	const canvas = run_board_cells.cells_of(size)
	const board = run_board_theme_roles.grid_of(canvas)
	const layout = run_board_theme_layout.layout_of(BLANK, board, canvas)

	if (layout === undefined) return undefined
	const module = factory(run_board_theme_host_api.theme_api_of(layout, board))

	return run_board_theme_host_frame.part_of(module, layout, 'opening').ticks * TICK_MS
}

// The opening a start of `theme` on a screen of `size` asks its preparer for; none where the theme or
// the size is not known, or the opening is empty.
function start_parts(theme: Theme | undefined, size: TerminalSize | undefined): Array<PartAsk> {
	if (theme === undefined || size === undefined) return []
	const ms = opening_ms(theme, size) ?? 0

	return ms > 0 ? [['opening', ms]] : []
}

const run_board_theme_opening_ms = { opening_ms, start_parts }

export { run_board_theme_opening_ms }
