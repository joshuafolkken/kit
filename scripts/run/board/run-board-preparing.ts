import { run_board_cells_ansi } from './run-board-cells-ansi'
import type { TerminalSize } from './run-board-fit'
import type { Layer } from './run-board-layer'

// The mark a live board shows in the middle of the screen while a theme's sounds render: a render of a
// theme's NOTICE takes up to seconds the first time after the sound sources change
// (`run-board-sound-wav.ts`), and the board draws no frame while it runs. The frame carrying the mark is
// written first and the render runs after it (`run-board-live-sound.ts`), so the mark stays on screen,
// still, for as long as the render holds the thread; the next frame draws the board without it. Nothing
// is drawn while no sound renders, so every theme's look is unchanged then. One string draws it on the
// terminal and on a served board alike: painted onto a frame's cells as a layer, or written as it is
// before the first frame.

const WORDS = '♪ preparing sound…'
const PAD = '  '
const INNER_WIDTH = WORDS.length + PAD.length + PAD.length
// The box's sides, one cell each side of the words.
const SIDES = '││'
const BOX_WIDTH = INNER_WIDTH + SIDES.length
const BOX_ROWS = 3
const HALF = 2
const BOLD = '\u{1B}[1m'
const RESET = '\u{1B}[0m'

// The box's three lines, its frame around the words.
function box_lines(): Array<string> {
	const rule = '─'.repeat(INNER_WIDTH)

	return [`┌${rule}┐`, `│${PAD}${WORDS}${PAD}│`, `└${rule}┘`]
}

function moved(row: number, column: number): string {
	return `\u{1B}[${String(row + 1)};${String(column + 1)}H`
}

// The mark as positioned text, centered on `size`; none where the screen has no room for the whole box,
// which is never drawn in part.
function text_of(size: TerminalSize): string {
	if (size.columns < BOX_WIDTH || size.rows < BOX_ROWS) return ''
	const top = Math.floor((size.rows - BOX_ROWS) / HALF)
	const left = Math.floor((size.columns - BOX_WIDTH) / HALF)
	const lines = box_lines().map((line, index) => `${moved(top + index, left)}${line}`)

	return `${BOLD}${lines.join('')}${RESET}`
}

// The mark over the frame while `is_preparing` says a render is due after it; nothing otherwise. It has
// no motion of its own: the frame after the render is the next one the other layers wake for.
function layer(is_preparing: () => boolean): Layer {
	return {
		is_decor: false,
		next_change_ms: () => Infinity,
		draw: (canvas) => {
			if (is_preparing()) run_board_cells_ansi.paint(canvas, text_of(canvas))
		},
	}
}

// A screen of unknown size: the mark is not drawn.
const NO_ROOM: TerminalSize = { rows: 0, columns: 0 }

const run_board_preparing = { NO_ROOM, WORDS, layer, text_of }

export { run_board_preparing }
