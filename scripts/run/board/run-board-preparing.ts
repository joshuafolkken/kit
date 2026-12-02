import { run_board_cells_ansi } from './run-board-cells-ansi'
import type { TerminalSize } from './run-board-fit'
import type { Layer } from './run-board-layer'

// The mark a live board shows in the middle of the screen while sounds render: a theme's sounds render
// the first time it is shown after the sound sources change (`run-board-sound-wav.ts`) — a NOTICE up to
// about a second — and the board draws no frame while they do. Whenever a frame would render, it draws
// the mark and renders nothing; the next frame renders under the mark already on screen
// (`run-board-spin.ts`), so the mark stays, still, for as long as the render holds the thread, and the
// frame after it draws the board without it. Nothing is drawn while no sound renders, so every theme's
// look is unchanged then. One string draws it on the terminal and on a served board alike: painted onto
// a frame's cells as a layer, or written as it is before the first frame.

const WORDS = '♪ preparing sound…'
// joshuafolkken/kit#9216: the same box from the moment the board takes the screen until its first frame,
// which its worker's start and first read hold; the first frame's full write clears it. Its mark is one
// no icon set draws, so the board's restyle leaves it as it is.
const LOADING = '◇ reading the board…'
const PAD = '  '
// One width for both, so the sound's box drawn over the loading one leaves none of it behind.
const INNER_WIDTH = Math.max(WORDS.length, LOADING.length) + PAD.length + PAD.length
// The box's sides, one cell each side of the words.
const SIDES = '││'
const BOX_WIDTH = INNER_WIDTH + SIDES.length
const BOX_ROWS = 3
const HALF = 2
const BOLD = '\u{1B}[1m'
const RESET = '\u{1B}[0m'

// The box's three lines, its frame around the words.
function box_lines(words: string): Array<string> {
	const rule = '─'.repeat(INNER_WIDTH)

	return [`┌${rule}┐`, `│${PAD}${words.padEnd(INNER_WIDTH - PAD.length)}│`, `└${rule}┘`]
}

function moved(row: number, column: number): string {
	return `\u{1B}[${String(row + 1)};${String(column + 1)}H`
}

// The mark as positioned text, centered on `size`; none where the screen has no room for the whole box,
// which is never drawn in part.
function text_of(size: TerminalSize, words = WORDS): string {
	if (size.columns < BOX_WIDTH || size.rows < BOX_ROWS) return ''
	const top = Math.floor((size.rows - BOX_ROWS) / HALF)
	const left = Math.floor((size.columns - BOX_WIDTH) / HALF)
	const lines = box_lines(words).map((line, index) => `${moved(top + index, left)}${line}`)

	return `${BOLD}${lines.join('')}${RESET}`
}

// Whether the frame being made draws the mark, and whether the screen shows it now — the last frame
// written drew it, or the start wrote it. A board renders only while the mark is on screen.
interface MarkState {
	drawn: boolean
	on_screen: boolean
}

function mark_of(): MarkState {
	return { drawn: false, on_screen: false }
}

// The mark written on the screen by other means than a frame (the board's start).
function shown(mark: MarkState | undefined): void {
	if (mark !== undefined) mark.on_screen = true
}

// Whether the frame being made may render before it is written: it draws no mark, or the mark is on
// screen already. A frame that draws the mark first puts it on screen and renders nothing.
function may_render(mark: MarkState | undefined): boolean {
	return mark === undefined || !mark.drawn || mark.on_screen
}

// The frame written: the screen shows the mark where it drew it; the next frame decides afresh.
function written(mark: MarkState | undefined): void {
	if (mark === undefined) return
	mark.on_screen = mark.drawn
	mark.drawn = false
}

// The mark over the frame while `is_preparing` says a render is due at its moment; nothing otherwise.
// It has no motion of its own: the frame after the render is the next one the other layers wake for.
function layer(mark: MarkState, is_preparing: (at_ms: number) => boolean): Layer {
	return {
		is_decor: false,
		next_change_ms: () => Infinity,
		draw: (canvas, at_ms) => {
			mark.drawn = is_preparing(at_ms)
			if (mark.drawn) run_board_cells_ansi.paint(canvas, text_of(canvas))
		},
	}
}

// A screen of unknown size: the mark is not drawn.
const NO_ROOM: TerminalSize = { rows: 0, columns: 0 }

const run_board_preparing = {
	LOADING,
	NO_ROOM,
	WORDS,
	layer,
	mark_of,
	may_render,
	shown,
	text_of,
	written,
}

export { run_board_preparing }
export type { MarkState }
