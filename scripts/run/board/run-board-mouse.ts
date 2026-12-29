import { run_board_arrows } from './run-board-arrows'
import { run_board_fit_scroll, type ScrollHolder } from './run-board-fit-scroll'
import { run_board_hit, type Cell, type HitHolder } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'
import type { KeyInput } from './run-board-keys'
import type { Link } from './run-board-link'
import { run_board_scroll } from './run-board-scroll'
import type { BoardPorts } from './run-board-state'

// joshuafolkken/kit#9191: the clicks a live `run:board` reads while the terminal reports its mouse
// (`run-board-screen.ts`). Each SGR report — `ESC [ < button ; column ; row M`, `m` for a release — is
// taken out of the keys before they are read, a report cut at a chunk's end held for the next. A left
// press acts as the key under it is typed, or opens the link under it; a wheel's turn up or down
// scrolls the section under it as ↑ or ↓ does; every other report is dropped.

// eslint-disable-next-line no-control-regex -- a report opens with escape
const REPORT = /\u{1B}\[<[\d;]*[Mm]/gu
// eslint-disable-next-line no-control-regex, sonarjs/no-control-regex -- a report a chunk ended within
const CUT_REPORT = /\u{1B}(?:\[(?:<[\d;]*)?)?$/u
// eslint-disable-next-line no-control-regex -- a left button's press or a wheel's turn
const PRESS = /^\u{1B}\[<(?<button>0|64|65);(?<column>\d+);(?<row>\d+)M$/u
const { ARROW } = run_board_arrows
// The arrow a wheel turned up or down scrolls as (`run-board-scroll.ts`); never handed on as a key, so
// no key taker (an opening's skip, the ending, demo mode) reads it.
const WHEEL_ARROWS: ReadonlyMap<string, string> = new Map([
	['64', ARROW.up],
	['65', ARROW.down],
])

// A press read off a report: the cell, and the arrow a wheel's turn scrolls as — none for a left press.
interface Click extends Cell {
	wheel?: string | undefined
}

// What a chunk read: the keys left in it, the cells pressed and the start of a report it ended within.
interface MouseRead {
	keys: string
	clicks: Array<Click>
	held: string
}

// What a click does: the last frame's spans, what opens a URL, and the scroll a wheel or a click over a
// section makes that section's (`run-board-scroll.ts`).
interface MousePorts {
	hits: HitHolder
	open_url: (url: string) => Promise<void>
	scroll?: ScrollHolder | undefined
}

// The cell a report presses with the left button or turns the wheel over; none for a release, another
// button or a bad report.
function pressed(report: string): Click | undefined {
	const cell = PRESS.exec(report)?.groups

	if (cell === undefined) return undefined
	const at = { column: Number(cell['column']), row: Number(cell['row']) }

	return { ...at, wheel: WHEEL_ARROWS.get(cell['button'] ?? '') }
}

function clicks_in(text: string): Array<Click> {
	return [...text.matchAll(REPORT)].flatMap(([report]) => pressed(report) ?? [])
}

// `chunk` after what the last one held, its reports taken out of its keys.
function read_mouse(held: string, chunk: string): MouseRead {
	const text = `${held}${chunk}`
	const cut = CUT_REPORT.exec(text)
	const whole = cut === null ? text : text.slice(0, cut.index)

	return { keys: whole.replaceAll(REPORT, ''), clicks: clicks_in(whole), held: cut?.[0] ?? '' }
}

// A left press's action: the key under it handed on as typed, a URL opened; none off every span.
function act_press(cell: Cell, mouse: MousePorts, on_data: (chunk: string) => void): void {
	const action = run_board_hit.action_at(mouse.hits.current, cell)

	if (action === undefined) return
	if (run_board_hit.is_url(action)) void mouse.open_url(action)
	else on_data(action)
}

// A wheel's turn scrolls the section under it; over a section that never scrolls, or above every
// heading, it scrolls none.
function act_wheel(cell: Cell, mouse: MousePorts, wheel: string): void {
	if (run_board_scroll.section_at(mouse.hits.current, cell.row) === undefined) return
	run_board_scroll.scrolled(mouse.scroll, wheel)
}

// A click's action: the section under it made the one the arrows scroll, then that section scrolled by
// a wheel's turn, or a left press acted on.
function act(cell: Click, mouse: MousePorts, on_data: (chunk: string) => void): void {
	if (mouse.scroll !== undefined) run_board_scroll.pointed(mouse.scroll, mouse.hits.current, cell)

	if (cell.wheel === undefined) act_press(cell, mouse, on_data)
	else act_wheel(cell, mouse, cell.wheel)
}

// The keys with each click read off them before they reach `on_data`.
function clicking(keys: KeyInput, mouse: MousePorts): KeyInput {
	return {
		...keys,
		listen: (on_data) => {
			let held = ''

			keys.listen((chunk) => {
				const read = read_mouse(held, chunk)

				held = read.held
				for (const cell of read.clicks) act(cell, mouse, on_data)
				if (read.keys !== '') on_data(read.keys)
			})
		},
	}
}

// A board that names no way to open a link opens none: a click on one does nothing, as a key no action
// names. A terminal's opens it in the person's browser (`run-board-open-url.ts`).
async function open_nothing(): Promise<void> {
	await Promise.resolve()
}

// `link` with each link marked with its URL, so a click on it opens it. A board's worker draws its base
// through it too (`run-board-draw-ask.ts` → `rebuilt`), so a row keyed by a link is keyed alike on
// either thread (joshuafolkken/kit#9216).
function marking(link: Link): Link {
	return (text, url) => run_board_hit_mark.marked(url, link(text, url))
}

// The ports a live board reads its clicks through: its keys read clicks and wheels off, its links marked
// with their URL, and the scroll its arrows and wheel move (`run-board-scroll.ts`). A board nobody types
// into, its keys or its frames not on a terminal, is left as it was: its keys are read only off a
// terminal (`run-board-keys.ts`).
function clickable(board: BoardPorts): BoardPorts {
	if (board.keys?.is_tty !== true || !board.is_tty) return board

	const hits = run_board_hit.holder_of()
	const scroll = run_board_fit_scroll.holder_of()
	const mouse = { hits, open_url: board.open_url ?? open_nothing, scroll }
	const keys = clicking(board.keys, mouse)

	return { ...board, hits, scroll, keys, link: marking(board.link) }
}

const run_board_mouse = { clickable, clicking, marking, read_mouse }

export { run_board_mouse }
export type { MousePorts, MouseRead }
