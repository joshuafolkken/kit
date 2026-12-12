import type { IUnicodeHandling } from '@xterm/xterm'
import { run_board_demo_switches } from '#scripts/run/board/run-board-demo-switches'
import { run_board_icons } from '#scripts/run/board/run-board-icons'
import {
	run_board_keys,
	type Controls,
	type KeyInput,
	type StopSwitch,
} from '#scripts/run/board/run-board-keys'
import { run_board_paint } from '#scripts/run/board/run-board-paint'
import type { BoardPorts, BoardState, DrawKind, Pace } from '#scripts/run/board/run-board-state'
import { run_board_switch_mark, type SwitchFrame } from '#scripts/run/board/run-board-switch-mark'
import { run_board_serve_link } from '#scripts/run/board/serve/run-board-serve-link'
import { run_board_sound_desk } from '#scripts/run/board/sound/run-board-sound-desk'
import { run_board_sound_option } from '#scripts/run/board/sound/run-board-sound-option'
import { run_board_sound_player } from '#scripts/run/board/sound/run-board-sound-player'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import { run_board_tick_shown, type ShownPorts } from '#scripts/run/board/tick/run-board-tick-shown'
import type { Hello } from '#scripts/run/board/wire/run-board-wire-message'
import { run_board_web_clock } from './run-board-web-clock'
import type { WebRound } from './run-board-web-round'
import { run_board_web_store, type StoreAt } from './run-board-web-store'

// joshuafolkken/kit#9182: the ports a browser's board is watched through (`run-board-live.ts` → `watch`):
// the page's xterm.js terminal for the screen, its size and its keys — the mouse reports xterm.js sends
// with them — the page's storage for the folds, theme and sound switch, the page's buttons, links
// opened in the page, the browser's own sounds and clock, the display's frames to sleep on, and the
// rounds its server sent (`run-board-web-round.ts`), drawn by the tick a terminal draws a posted round
// with (`run-board-tick-shown.ts`). Nothing is read here: a read the board would take is the
// server's, and no setting leaves the page.

// What the board needs of the page's terminal (xterm.js): its `unicode` takes the board's measure
// (`run-board-web-widths.ts`).
interface PageTerminal {
	readonly cols: number
	readonly rows: number
	readonly unicode: Pick<IUnicodeHandling, 'activeVersion' | 'register'>
	write: (data: string) => void
	onData: (listener: (data: string) => void) => unknown
	onBinary: (listener: (data: string) => void) => unknown
}

// What the page's `?stats` shows of the board (`run-board-serve-stats.ts`); none without it.
interface PageStats {
	message: (bytes: number) => void
	// A round arrived (`run-board-web-main.ts`): its bytes and which of its parts it carries.
	round: (bytes: number, parts: { fast: boolean; slow: boolean }) => void
	// A second's tick, from its round to its frame written.
	tick: (ms: number) => void
	pong: (at: number) => void
	// The board started its loop, the splash passed (`run-board-web-main.ts` → `played`).
	started?: () => void
	key: () => void
	frame: (ms: number) => void
	// A theme switch reached the screen (`run-board-switch-mark.ts`), as the terminal's `--timing` times it.
	switched?: (frame: SwitchFrame) => void
	// The sound worker's line, read at each draw (`run-board-web-sound-prepare.ts`).
	sound?: (line: () => string) => void
}

type NoticeShown = 'lost' | 'stopped' | 'none'

// The page a browser board is drawn in.
interface Page {
	terminal: PageTerminal
	socket_url: string
	store: StoreAt
	// The notice bar: `lost` says the board is not running here (the alarm), `stopped` that its server
	// stopped cleanly and the board comes back by itself (calm), `none` hides it.
	notice: (shown: NoticeShown) => void
	// Says the board stopped drawing here, and why, until the page is reloaded — as a terminal board
	// leaves with the error's stack.
	stopped: (reason: string) => void
	// Opens a web address the board's click landed on (`run-board-serve-link.ts` → `board_links`).
	open: (url: string) => void
	// Tells the page's buttons what they show (`run-board-serve-controls.ts` → `state`).
	state: (shown: Readonly<Record<string, unknown>>) => void
	// Loads the page anew, back to its splash: where the board's quit switch leaves, its ending played.
	reload: () => void
	stats?: PageStats | undefined
	// The sound preparer's worker script, digested; none where none is built.
	worker_url?: string | undefined
}

// What the board hands its buttons — the sound switch's flip, a theme shown, demo mode toggled, its
// quit switch — kept for the page's buttons to press.
interface Pressed {
	flip: (() => void) | undefined
	show: ((value: Theme | '') => void) | undefined
	toggle: (() => void) | undefined
	quit: (() => void) | undefined
	// Steps the frame ceiling as demo mode's key does; none until the board listens.
	ceiling?: (() => void) | undefined
	// Takes keys typed, as the terminal's own listener does; none until the board listens.
	typed?: ((chunk: string) => void) | undefined
	// The board's stop where its server stopped cleanly, and its start again as the server is back;
	// none on a board in no theme, which has no ending to play.
	stop?: StopSwitch | undefined
}

// What a browser board is drawn with.
interface WebBoard {
	page: Page
	hello: Hello
	rounds: WebRound
	pressed: Pressed
}

const NOT_HERE = 'run:board: a browser board reads nothing; its server does'

async function not_here(): Promise<never> {
	await Promise.resolve()

	throw new Error(NOT_HERE)
}

function ignore(): void {
	// a browser has no terminal mode to set and nothing to put back on leaving
}

// The keys typed, Ctrl-C taken out: a typed Ctrl-C leaves nothing here — the page's power button is
// the board's quit switch.
function listened({ page, pressed }: WebBoard): KeyInput['listen'] {
	return (on_data) => {
		function typed(chunk: string): void {
			page.stats?.key()
			const kept = chunk.replaceAll(run_board_keys.CTRL_C, '')

			if (kept !== '') on_data(kept)
		}

		pressed.typed = typed
		page.terminal.onData(typed)
		page.terminal.onBinary(typed)
	}
}

// Demo mode's switches as the page's buttons show them: the frame ceiling switched and the one in force.
function switches_shown(): Readonly<Record<string, boolean | number>> {
	const { is_switched_ceiling, max_fps } = run_board_demo_switches

	return { ceiling: is_switched_ceiling(), fps: max_fps() }
}

// The switches the board hands its controls, kept for the page's buttons to press.
function handed(pressed: Pressed): Omit<Controls, 'shown'> {
	return {
		sound: (flip) => {
			pressed.flip = flip
		},
		theme: (show) => {
			pressed.show = show
		},
		demo: (toggle) => {
			pressed.toggle = toggle
		},
		ceiling: (step) => {
			pressed.ceiling = step
		},
		quit: (interrupt) => {
			pressed.quit = interrupt
		},
		stop: (stop) => {
			pressed.stop = stop
		},
	}
}

function controls_of(board: WebBoard): Controls {
	const { pressed, page } = board

	return {
		...handed(pressed),
		shown: (theme, is_demo, effect = '', is_smooth?) => {
			page.state({ theme, demo: is_demo, effect, smooth: is_smooth, ...switches_shown() })
		},
	}
}

function keys_of(board: WebBoard): KeyInput {
	const { page, hello } = board
	const store = run_board_web_store.store_of(page.store, hello, (is_on) => {
		page.state({ sound: is_on })
	})

	return {
		is_tty: true,
		raw: ignore,
		listen: listened(board),
		close: ignore,
		// Leaving, as Ctrl-C leaves a terminal board: the page loaded anew, back at its splash.
		interrupt: () => {
			page.reload()
		},
		store,
		controls: controls_of(board),
	}
}

// What the page's stats are told of each timed draw: the frames turned between seconds, and each
// second's tick (`run-board-tick-shown.ts`).
const TIMED: ReadonlyMap<DrawKind, (stats: PageStats, ms: number) => void> = new Map([
	[
		'turn',
		(stats: PageStats, ms: number) => {
			stats.frame(ms)
		},
	],
	[
		'tick',
		(stats: PageStats, ms: number) => {
			stats.tick(ms)
		},
	],
])

// Each frame's compose and write timed for the page's stats; every other draw as it is.
function timer_of(stats: PageStats | undefined): BoardPorts['time_draw'] {
	if (stats === undefined) return undefined

	return function timed<T>(kind: DrawKind, draw: () => T): T {
		const told = TIMED.get(kind)

		if (told === undefined) return draw()
		const start_ms = performance.now()
		const result = draw()

		told(stats, performance.now() - start_ms)

		return result
	}
}

// Its sounds the browser's own, in the theme it starts in: the cues through the board's desk, the
// trill in the theme's voice (`run-board-sound-option.ts` → `typing_sound_of`).
function sounds_of(theme: Theme | undefined): Pick<BoardPorts, 'cue' | 'typing_sound'> {
	const desk = run_board_sound_desk.desk_of()

	return {
		cue: (name) => {
			run_board_sound_desk.played(desk, run_board_sound_player.cue_file(name))
		},
		typing_sound: run_board_sound_option.typing_sound_of(theme),
	}
}

function opened(page: Page): BoardPorts['open_url'] {
	return async (url) => {
		await Promise.resolve()
		if (run_board_serve_link.is_web_url(url)) page.open(url)
	}
}

// What every browser board has alike: no reads, a screen drawing 24-bit color, the display's frames.
const FIXED = {
	read_plan: not_here,
	read_closed: not_here,
	mark: not_here,
	push: not_here,
	sleep: run_board_web_clock.sleep,
	link: String,
	is_tty: true,
	form: 'screen',
	on_exit: ignore,
	color_depth: () => run_board_paint.RGB_COLOR_DEPTH,
} satisfies Partial<BoardPorts>

// The page's terminal as the board's screen: what it writes to, its size and its colors.
function screen_ports_of(page: Page): Pick<BoardPorts, 'write' | 'size' | 'color_depth'> {
	return {
		write: (bytes) => {
			page.terminal.write(bytes)
		},
		size: () => ({ columns: page.terminal.cols, rows: page.terminal.rows }),
		color_depth: FIXED.color_depth,
	}
}

// Each theme switch's way to the screen told to the page's stats, by the mark the terminal times it
// with; none without `?stats`.
function switches_told(stats: PageStats | undefined): void {
	run_board_switch_mark.listen(
		stats?.switched === undefined
			? undefined
			: (frame) => {
					stats.switched?.(frame)
				},
	)
}

// The tick with no open moment of its own: the page opens at its own load, not the server's start, so
// the server's judgement of the saved plan, sent on the wire, is the one drawn
// (joshuafolkken/kit#9436).
async function unjudged_tick(
	state: BoardState,
	ports: ShownPorts,
	pace?: Pace,
): Promise<BoardState> {
	return await run_board_tick_shown.tick(state, { ...ports, opened_ms: undefined }, pace)
}

// The board's ports in the page, starting in `theme`.
function ports_of(board: WebBoard, theme: Theme | undefined): BoardPorts {
	const { page, hello, rounds } = board
	const { launch } = hello
	const launched = launch.theme === '' ? undefined : launch.theme

	switches_told(page.stats)

	return {
		...FIXED,
		now: Date.now,
		gather: rounds.gather,
		...screen_ports_of(page),
		keys: keys_of(board),
		icons: run_board_icons.following(launch.icons, launched, theme),
		...sounds_of(theme),
		tick: unjudged_tick,
		open_url: opened(page),
		time_draw: timer_of(page.stats),
	}
}

const run_board_web_ports = { ports_of, screen_ports_of, switches_shown, unjudged_tick }

export { run_board_web_ports }
export type { NoticeShown, Page, PageStats, PageTerminal, Pressed, WebBoard }
