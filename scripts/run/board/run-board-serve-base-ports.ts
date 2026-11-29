import type { Base, BaseParameters } from './run-board-base'
import { run_board_hit, type HitHolder } from './run-board-hit'
import { run_board_hit_mark } from './run-board-hit-mark'
import { run_board_live } from './run-board-live'
import type { BoardPorts, BoardState } from './run-board-state'
import { run_board_theme } from './run-board-theme'

// joshuafolkken/kit#9182: the ports a served board's server draws one browser's second through, so the
// board's own tick (`run-board-tick.ts`) draws it as that browser's board would have — as
// `run-board-live.ts` assembles a live board's: its links marked for a click, the click spans kept, the
// footer the frame loop ends on, the folds and sound switch said, and, for a themed second, the plain
// ports its frame falls back on (`run-board-live.ts` → `tick_ports`). What the tick writes is kept, not
// written: the browser restyles and draws it (`run-board-web-tick.ts`).

// What the last tick drew: its text, whether through the plain ports, and its click spans.
interface Capture {
	text: string
	plain: boolean
	hits: HitHolder
}

// What a browser's seconds are drawn from: the server's ports and when its board opened, which a plan
// read before it is drawn faint by (`run-board-tick-draw.ts` → `saved_of`).
interface BaseHost {
	board: BoardPorts
	opened_ms: number
}

function capture_of(): Capture {
	return { text: '', plain: false, hits: run_board_hit.holder_of() }
}

function kept(capture: Capture, is_plain: boolean): BoardPorts['write'] {
	return (text) => {
		capture.text = text
		capture.plain = is_plain
	}
}

function ignore(): void {
	// what a theme already drew is the browser's to write
}

// Nothing is sounded, timed or run here: the browser's board does all of that.
const SILENT: Partial<BoardPorts> = {
	cue: undefined,
	typing_sound: undefined,
	player: undefined,
	theme_run: undefined,
	time_draw: undefined,
	enter_stage: undefined,
	write_drawn: ignore,
}

// The ports both looks share: the browser's pane, folds, sound switch and demo footer, its links marked
// and its clicks kept.
function shared_of(host: BaseHost, parameters: BaseParameters, capture: Capture): BoardPorts {
	const { board } = host
	const size = { columns: parameters.columns, rows: parameters.rows }
	const folded = new Set(parameters.folded)
	const ports: BoardPorts = {
		...board,
		...SILENT,
		hits: capture.hits,
		link: (text, url) => run_board_hit_mark.marked(url, board.link(text, url)),
		is_tty: true,
		is_live: true,
		size: () => size,
		folded: () => folded,
		sound: () => parameters.sound,
		opened_ms: host.opened_ms,
		demo_shown: parameters.demo,
		frame_stat: () => parameters.stat ?? '',
	}

	return { ...ports, footer: run_board_live.footer_of(ports) }
}

// A themed second's ports, the plain ones its frame falls back on beside them; a plain second's alone.
function ports_of(host: BaseHost, parameters: BaseParameters, capture: Capture): BoardPorts {
	const shared = shared_of(host, parameters, capture)

	if (parameters.plain) {
		const plain = run_board_live.plain_of({ ...shared, theme: undefined, icons: parameters.icons })

		return { ...plain, write: kept(capture, true) }
	}

	const themed = run_board_theme.themed({ ...shared, icons: parameters.icons }, parameters.theme)
	const drawing = { ...themed, types_rows: true, write: kept(capture, false), write_drawn: ignore }
	const plain_ports = { ...run_board_live.plain_of(drawing), write: kept(capture, true) }

	return { ...drawing, plain_ports }
}

// The second the tick drew, as a browser draws on it.
function base_of(capture: Capture, state: BoardState): Base {
	const { spots, lamps, colons, keyed, typing, alert_level, dated_clocks } = state

	return {
		plain: capture.plain,
		text: capture.text,
		spots,
		lamps,
		colons,
		keyed,
		alert_level,
		dated_clocks,
		typing: { lines: typing.lines, done_ms: typing.done_ms },
		hits: capture.hits.current,
	}
}

const run_board_serve_base_ports = { base_of, capture_of, ports_of }

export { run_board_serve_base_ports }
export type { BaseHost, Capture }
