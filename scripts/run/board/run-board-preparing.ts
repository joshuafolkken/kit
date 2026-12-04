import { run_board_cells_ansi } from './run-board-cells-ansi'
import type { TerminalSize } from './run-board-fit'
import type { Layer } from './run-board-layer'
import { run_board_paint } from './run-board-paint'

// The mark a live board shows in the middle of the screen while sounds render: a theme's sounds render
// the first time it is shown after the sound sources change (`run-board-sound-wav.ts`) — a NOTICE up to
// about a second — and the board draws no frame while they do. It shows too, for as long as it lasts,
// while an effect waits for its sound from a preparer (`run-board-theme-held.ts` → `is_holding`). Whenever a frame would render, it draws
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
// A showing whose preparation failed — its store not writable, its preparer failed, gone or silent
// (`run-board-sound-prepare-book.ts`): the same box says so for `FAILURE_SHOWN_MS`, then goes; the
// theme stays silent until it is shown again.
const FAILED = '♪ sound not prepared'
const FAILURE_SHOWN_MS = 5000
const PAD = '  '
// One width for all, so a box drawn over another leaves none of it behind.
const INNER_WIDTH = Math.max(WORDS.length, LOADING.length, FAILED.length) + PAD.length + PAD.length
// The box's sides, one cell each side of the words.
const SIDES = '││'
const BOX_WIDTH = INNER_WIDTH + SIDES.length
const BOX_ROWS = 3
const HALF = 2
const BOLD = '\u{1B}[1m'
// The box takes no theme's look: it shows before a theme is loaded, at the start and at a switch, so it
// is white wherever the screen draws color, on a terminal and in a browser alike.
const WHITE = '\u{1B}[97m'
const RESET = '\u{1B}[0m'
// A screen of unknown size: the mark is not drawn.
const NO_ROOM: TerminalSize = { rows: 0, columns: 0 }

function open_of(is_colored: boolean): string {
	return is_colored ? `${BOLD}${WHITE}` : BOLD
}

// The box's three lines, its frame around the words.
function box_lines(words: string): Array<string> {
	const rule = '─'.repeat(INNER_WIDTH)

	return [`┌${rule}┐`, `│${PAD}${words.padEnd(INNER_WIDTH - PAD.length)}│`, `└${rule}┘`]
}

function moved(row: number, column: number): string {
	return `\u{1B}[${String(row + 1)};${String(column + 1)}H`
}

// The mark as positioned text, centered on `size`, bold, and white where the screen draws color; none
// where the screen has no room for the whole box, which is never drawn in part.
function text_of(size: TerminalSize, words = WORDS, is_colored = true): string {
	if (size.columns < BOX_WIDTH || size.rows < BOX_ROWS) return ''
	const top = Math.floor((size.rows - BOX_ROWS) / HALF)
	const left = Math.floor((size.columns - BOX_WIDTH) / HALF)
	const lines = box_lines(words).map((line, index) => `${moved(top + index, left)}${line}`)

	return `${open_of(is_colored)}${lines.join('')}${RESET}`
}

// Where the box is written: the board's write, the one past its theme's restyle, its size and colors.
interface BoxPorts {
	write: (text: string) => void
	write_drawn?: ((text: string) => void) | undefined
	size?: (() => TerminalSize) | undefined
	color_depth?: (() => number) | undefined
}

function is_colored_on(ports: BoxPorts): boolean {
	const depth = ports.color_depth?.() ?? run_board_paint.color_depth()

	return depth > run_board_paint.NO_COLOR_DEPTH
}

// The write that puts text on the screen as it is: past a theme's restyle, which would draw the box in
// the theme's look.
function drawn_write(ports: BoxPorts): (text: string) => void {
	return ports.write_drawn ?? ports.write
}

// The mark written before the first frame, as it is; none on a screen of unknown size.
function write_box(ports: BoxPorts, words = WORDS): void {
	const box = text_of(ports.size?.() ?? NO_ROOM, words, is_colored_on(ports))

	if (box !== '') drawn_write(ports)(box)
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

// A failed preparation the box tells of, from the first frame that draws it.
interface Failure {
	from_ms: number | undefined
}

// The failure that frames tell of now, none where there is none.
type Failed = () => Failure | undefined

// The words the frame at `at_ms` tells of `failure` in: for `FAILURE_SHOWN_MS` from the first frame
// that does; none after, or with no failure.
function told_words(failure: Failure | undefined, at_ms: number): string | undefined {
	if (failure === undefined) return undefined
	failure.from_ms ??= at_ms

	return at_ms < failure.from_ms + FAILURE_SHOWN_MS ? FAILED : undefined
}

// The moment the box telling of `failure` goes, so a frame is drawn without it then; none otherwise.
function told_until(failure: Failure | undefined, now_ms: number): number {
	const until_ms = (failure?.from_ms ?? -Infinity) + FAILURE_SHOWN_MS

	return now_ms < until_ms ? until_ms : Infinity
}

function is_none(): boolean {
	return false
}

// The mark over the frame while `is_preparing` says a render is due at its moment, or while `is_held`
// says an effect waits for a sound the preparer makes; else the failure `failed` tells of, for its time;
// nothing otherwise. Only a render due holds back the frame's own (`may_render`): a held effect renders
// nothing on the board's thread, so the frames under its mark go on as ever. The mark has no motion of
// its own: the frame after the render or the release is the next one the other layers wake for.
function layer(
	mark: MarkState,
	is_preparing: (at_ms: number) => boolean,
	failed?: Failed,
	is_held: () => boolean = is_none,
): Layer {
	return {
		is_decor: false,
		next_change_ms: (now_ms) => told_until(failed?.(), now_ms),
		draw: (canvas, at_ms) => {
			mark.drawn = is_preparing(at_ms)
			const words = mark.drawn || is_held() ? WORDS : told_words(failed?.(), at_ms)

			if (words !== undefined) run_board_cells_ansi.paint(canvas, text_of(canvas, words))
		},
	}
}

const run_board_preparing = {
	FAILED,
	FAILURE_SHOWN_MS,
	LOADING,
	NO_ROOM,
	WORDS,
	layer,
	mark_of,
	may_render,
	shown,
	text_of,
	write_box,
	written,
}

export { run_board_preparing }
export type { Failed, Failure, MarkState }
