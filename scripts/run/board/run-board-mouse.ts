import { run_board_hit, type Cell, type HitHolder } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'
import type { KeyInput } from './run-board-keys'
import type { Link } from './run-board-link'
import type { BoardPorts } from './run-board-state'

// joshuafolkken/kit#9191: the clicks a live `run:board` reads while the terminal reports its mouse
// (`run-board-screen.ts`). Each SGR report — `ESC [ < button ; column ; row M`, `m` for a release — is
// taken out of the keys before they are read, a report cut at a chunk's end held for the next. A left
// press acts as the key under it is typed, or opens the link under it; every other report is dropped.

// eslint-disable-next-line no-control-regex -- a report opens with escape
const REPORT = /\u{1B}\[<[\d;]*[Mm]/gu
// eslint-disable-next-line no-control-regex, sonarjs/no-control-regex -- a report a chunk ended within
const CUT_REPORT = /\u{1B}(?:\[(?:<[\d;]*)?)?$/u
// eslint-disable-next-line no-control-regex -- a left button's press
const LEFT_PRESS = /^\u{1B}\[<0;(?<column>\d+);(?<row>\d+)M$/u

// What a chunk read: the keys left in it, the cells pressed and the start of a report it ended within.
interface MouseRead {
	keys: string
	clicks: Array<Cell>
	held: string
}

// What a click does: the last frame's spans and what opens a URL.
interface MousePorts {
	hits: HitHolder
	open_url: (url: string) => Promise<void>
}

// The cell a report presses with the left button; none for a release, another button or a bad report.
function pressed(report: string): Cell | undefined {
	const cell = LEFT_PRESS.exec(report)?.groups

	return cell === undefined
		? undefined
		: { column: Number(cell['column']), row: Number(cell['row']) }
}

function clicks_in(text: string): Array<Cell> {
	return [...text.matchAll(REPORT)].flatMap(([report]) => pressed(report) ?? [])
}

// `chunk` after what the last one held, its reports taken out of its keys.
function read_mouse(held: string, chunk: string): MouseRead {
	const text = `${held}${chunk}`
	const cut = CUT_REPORT.exec(text)
	const whole = cut === null ? text : text.slice(0, cut.index)

	return { keys: whole.replaceAll(REPORT, ''), clicks: clicks_in(whole), held: cut?.[0] ?? '' }
}

// A click's action: the key under it handed on as typed, a URL opened; none off every span.
function act(cell: Cell, mouse: MousePorts, on_data: (chunk: string) => void): void {
	const action = run_board_hit.action_at(mouse.hits.current, cell)

	if (action === undefined) return
	if (run_board_hit.is_url(action)) void mouse.open_url(action)
	else on_data(action)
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

// The ports a live board reads its clicks through: its keys read clicks off, its links marked with their
// URL. A board nobody types into, its keys or its frames not on a terminal, is left as it was: its keys
// are read only off a terminal (`run-board-keys.ts`).
function clickable(board: BoardPorts): BoardPorts {
	if (board.keys?.is_tty !== true || !board.is_tty) return board

	const hits = run_board_hit.holder_of()
	const mouse = { hits, open_url: board.open_url ?? open_nothing }

	return { ...board, hits, keys: clicking(board.keys, mouse), link: marking(board.link) }
}

const run_board_mouse = { clickable, clicking, marking, read_mouse }

export { run_board_mouse }
export type { MousePorts, MouseRead }
