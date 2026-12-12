import { run_board_cells } from '#scripts/run/board/run-board-cells'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import type { PartAsk } from '#scripts/run/board/sound/run-board-sound-prepare-book'
import { run_board_theme_host_api } from './host/run-board-theme-host-api'
import { run_board_theme_host_frame } from './host/run-board-theme-host-frame'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import type { PartName, ThemeLayout, ThemeModule } from './host/run-board-theme-host-types'
import type { Theme } from './run-board-theme-defs'
import { run_board_theme_layout, type LayoutView } from './run-board-theme-layout'
import { run_board_theme_registry } from './run-board-theme-registry'
import { run_board_theme_roles } from './run-board-theme-roles'

// How long a theme's opening and ending play on a screen of a given size, known before the board's
// first frame, so a start's preparer is asked for the opening's sound with the theme's own
// (`run-board-live-sound.ts` → `trill_of`) and the start plays it, and for the ending's ahead of the
// exit. A part's length reads the theme's layout by the screen's rows and columns alone, never by the
// board drawn under it (`run-board-theme-opening-ms.test.ts` holds every theme to that), so the theme is
// built over a blank board of that size. Where a frame's part is of another length after all, the frame
// asks for it, as any part of a new length is.

const { TICK_MS } = run_board_theme_host_state
// A board with nothing kit laid out on it.
const BLANK: LayoutView = { lamps: [], keyed: [], colons: [], spots: [] }

// The parts a showing asks of the preparer with its theme: those its start waits for, and those asked
// ahead, which nothing waits for — with the letter paces its module types its events at (F53), whose
// typing loops are asked ahead too.
interface ShowingParts {
	waited: ReadonlyArray<PartAsk>
	ahead: ReadonlyArray<PartAsk>
	paces?: ReadonlyArray<number>
}

// `theme` built over a blank board of `size`, with its layout; none for a theme the board cannot draw.
function built_of(
	theme: Theme,
	size: TerminalSize,
): { module: ThemeModule; layout: ThemeLayout } | undefined {
	const factory = run_board_theme_registry.factory_of(theme)

	if (factory === undefined) return undefined
	const canvas = run_board_cells.cells_of(size)
	const board = run_board_theme_roles.grid_of(canvas)
	const layout = run_board_theme_layout.layout_of(BLANK, board, canvas)

	if (layout === undefined) return undefined

	try {
		return { module: factory(run_board_theme_host_api.theme_api_of(layout, board)), layout }
	} catch {
		// A theme that throws as it is built is dropped on its first frame (`run-board-theme-drop.ts`).
		return undefined
	}
}

// The length of `theme`'s part `name` on a screen of `size`; none for a theme the board cannot draw.
function part_ms(theme: Theme, size: TerminalSize, name: PartName): number | undefined {
	const built = built_of(theme, size)

	if (built === undefined) return undefined

	return run_board_theme_host_frame.part_of(built.module, built.layout, name).ticks * TICK_MS
}

// The letter paces `theme`'s module sets its events' text to type at (`ThemeModule.letter_ms`), the
// same the picture types by; none where it sets none or cannot be drawn.
function paces_of(theme: Theme, size: TerminalSize): ReadonlyArray<number> {
	const paces = built_of(theme, size)?.module.letter_ms ?? {}

	return [...new Set(Object.values(paces))]
}

// `theme`'s part `name` on a screen of `size` as an ask; none where it is empty.
function asked_part(theme: Theme, size: TerminalSize, name: PartName): Array<PartAsk> {
	const ms = part_ms(theme, size, name) ?? 0

	return ms > 0 ? [[name, ms]] : []
}

// The parts a showing of `theme` on a screen of `size` asks its preparer for: the opening, which its
// start waits for, and the ending and its module's letter paces, asked ahead; none where the size is
// not known.
function start_parts(theme: Theme, size: TerminalSize | undefined): ShowingParts {
	if (size === undefined) return { waited: [], ahead: [] }

	return {
		waited: asked_part(theme, size, 'opening'),
		ahead: asked_part(theme, size, 'ending'),
		paces: paces_of(theme, size),
	}
}

const run_board_theme_opening_ms = { part_ms, start_parts }

export { run_board_theme_opening_ms, type ShowingParts }
