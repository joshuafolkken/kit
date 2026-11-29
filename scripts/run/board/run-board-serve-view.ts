import { setTimeout as sleep } from 'node:timers/promises'
import type { SectionKey, TerminalSize } from './run-board-fit'
import { run_board_icons } from './run-board-icons'
import { run_board_keys, type Controls, type KeyInput } from './run-board-keys'
import { run_board_live } from './run-board-live'
import { run_board_paint } from './run-board-paint'
import type { Producer } from './run-board-serve-base'
import type { Shared } from './run-board-serve-hub'
import { run_board_serve_link } from './run-board-serve-link'
import { run_board_serve_sound } from './run-board-serve-sound'
import { run_board_sound_desk } from './run-board-sound-desk'
import { run_board_sound_option } from './run-board-sound-option'
import { run_board_sound_player } from './run-board-sound-player'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'
import type { ThemeValue } from './run-board-theme-run'

// joshuafolkken/kit#9182: one browser's view of a served board — a live board of its own
// (`run-board-live.ts` → `watch`) drawn at that browser's size, in its theme and with its folds, its
// bytes written to that browser alone and its keys read from it alone. Only the round it draws is
// shared (`run-board-serve-hub.ts`). Its first frame is whole, as a board's is on a screen it just
// entered, and it ends as its socket closes: its sleeps are cut, so its loop and timers end with it.
//
// What a terminal board keeps in `board.json` and `.env` — the folds, a theme switched to — a view
// keeps in its browser: it starts from what the page read out of its storage, and sends a `save`
// message where the terminal board would write. Nothing of a browser is kept here.
//
// The sound switch is kept there too, and the view's sounds play in its browser: its player tells the
// socket what to play and stop (`run-board-serve-sound.ts`), so a view sounds as a terminal board
// does, to the person watching it, and nothing sounds on the server's machine. `--sound` — else the
// account's saved switch — is what a browser that kept none starts with.
//
// A browser whose socket has more queued than `MAX_QUEUED_BYTES` is sent no frame until the queue
// empties, then a whole one.

// A control message as text, or the board's bytes.
type Message = string | Uint8Array

// One browser: `queued` is the bytes its socket has taken and not yet sent.
interface Viewer {
	send: (message: Message) => void
	queued: () => number
	close: () => void
}

// What the page read out of its storage, each part none where it kept none or one this board does not
// know.
interface Stored {
	folded: ReadonlySet<SectionKey> | undefined
	theme: ThemeValue | undefined
	sound: boolean | undefined
}

// What a view starts from: the size its window fits and what its browser kept.
interface Seat {
	size: TerminalSize
	stored: Stored
}

// What every view is drawn from: the server's ports, the launch's theme, who is told of a failed
// redraw, and what the views share.
interface ViewHost {
	board: BoardPorts
	theme: Theme | undefined
	failed?: ((cause: unknown) => void) | undefined
	shared: Shared
	// The seconds drawn for the browsers that draw the board themselves (`run-board-serve-base.ts`).
	producer?: Producer | undefined
}

// `flip_sound` and `show_theme` are the page's buttons: the sound switch flipped and a theme shown as
// the board's own keys do it (`run-board-keys.ts` → `Controls`).
interface View {
	key: (chunk: string) => void
	resize: (size: TerminalSize) => void
	flip_sound: () => void
	show_theme: (value: ThemeValue) => void
	toggle_demo: () => void
	close: () => void
}

// `live`: sent every write. `behind`: its socket fell behind, sent nothing. `due`: the queue emptied,
// so the next frame is drawn whole.
type Stage = 'live' | 'behind' | 'due'

interface ViewState {
	size: TerminalSize
	stage: Stage
	on_key: ((chunk: string) => void) | undefined
	flip: (() => void) | undefined
	show: ((value: ThemeValue) => void) | undefined
	toggle: (() => void) | undefined
	ending: AbortController
}

const KIBIBYTE = 1024
const MAX_QUEUED_BYTES = KIBIBYTE * KIBIBYTE
// The control messages: the size the view is drawn at from here on, what the browser is to keep, and
// the state its buttons show — the theme shown and the sound switch, each as it changes.
const SIZE_KIND = 'size' as const
const SAVE_KIND = 'save' as const
const STATE_KIND = 'state' as const
const ENCODER = new TextEncoder()

function sized(size: TerminalSize): string {
	return JSON.stringify({ type: SIZE_KIND, columns: size.columns, rows: size.rows })
}

function ignore(): void {
	// a browser has no terminal mode to set, and its Ctrl-C leaves the server up
}

function watch_queue(state: ViewState, viewer: Viewer): void {
	const queued = viewer.queued()

	if (queued > MAX_QUEUED_BYTES && state.stage === 'live') state.stage = 'behind'
	else if (queued === 0 && state.stage === 'behind') state.stage = 'due'
}

// The frame loop's question before each frame (`BoardPorts.whole_frame_due`): a view that fell behind
// starts again from a whole frame.
function whole_frame_due(state: ViewState, viewer: Viewer): boolean {
	watch_queue(state, viewer)
	if (state.stage !== 'due') return false
	state.stage = 'live'

	return true
}

function write(state: ViewState, viewer: Viewer, bytes: string): void {
	watch_queue(state, viewer)
	if (state.stage === 'live') viewer.send(ENCODER.encode(bytes))
}

// The page's buttons told what they show.
function said_state(viewer: Viewer, state: Readonly<Record<string, unknown>>): void {
	viewer.send(JSON.stringify({ type: STATE_KIND, ...state }))
}

// The launch's switch: `--sound`'s, else the account's saved one; none where neither says.
function launch_sound(host: ViewHost): boolean | undefined {
	return host.board.keys?.store?.load_sound?.()
}

// The sound switch the view starts with: its browser's, else the launch's, else on.
function sound_of(host: ViewHost, stored: Stored): boolean {
	return stored.sound ?? launch_sound(host) ?? true
}

// The view's store, its backend the browser: read from what the page sent, saved by a message the page
// writes into its storage. With nothing kept, the folds and the sound switch are the server's own
// store's as it reads them — the account's, the switch `--sound`'s where the launch set it.
function store_of(host: ViewHost, viewer: Viewer, stored: Stored): KeyInput['store'] {
	function save(kept: Readonly<Record<string, unknown>>): void {
		viewer.send(JSON.stringify({ type: SAVE_KIND, ...kept }))
	}

	return {
		load: () => stored.folded ?? host.board.keys?.store?.load() ?? new Set(),
		save: (folded) => {
			save({ folded: [...folded] })
		},
		load_sound: () => sound_of(host, stored),
		save_sound: (sound) => {
			save({ sound })
			said_state(viewer, { sound })
		},
		save_theme: (theme) => {
			save({ theme })
		},
	}
}

// A link a viewer clicked opens in that viewer's browser (`run-board-serve-link.ts`): its page is told
// the address, and nothing is ever opened on the server's machine. Only a web address is told.
function opened(viewer: Viewer, url: string): void {
	if (!run_board_serve_link.is_web_url(url)) return
	viewer.send(JSON.stringify({ type: run_board_serve_link.OPEN_KIND, url }))
}

// A viewer's Ctrl-C never reaches the board's keys: on a board a theme run draws, the key plays the
// ending the board then stays on (`run-board-theme-keys.ts` → `ending_input`), and a browser has its
// own way to leave. Only that byte is taken out; every other one passes as it came, and a chunk left
// empty is not handed on.
function viewer_keys(on_data: (chunk: string) => void): (chunk: string) => void {
	return (chunk) => {
		const kept = chunk.replaceAll(run_board_keys.CTRL_C, '')

		if (kept !== '') on_data(kept)
	}
}

// What the page's buttons work the board by, and how they are told the theme it shows.
function controls_of(viewer: Viewer, state: ViewState): Controls {
	return {
		sound: (flip) => {
			state.flip = flip
		},
		theme: (show) => {
			state.show = show
		},
		demo: (toggle) => {
			state.toggle = toggle
		},
		shown: (theme, is_demo) => {
			said_state(viewer, { theme, demo: is_demo })
		},
	}
}

function keys_of(state: ViewState, store: KeyInput['store'], controls: Controls): KeyInput {
	return {
		controls,
		is_tty: true,
		raw: ignore,
		listen: (on_data) => {
			state.on_key = viewer_keys(on_data)
		},
		close: () => {
			state.on_key = undefined
		},
		interrupt: ignore,
		store,
	}
}

// The server's ports with this browser in place of the terminal. A sleep cut by the view's end throws,
// which ends the view's loop; the leave `watch` registers is its own to call as it ends.
function ports_of(host: ViewHost, viewer: Viewer, state: ViewState, seat: Seat): BoardPorts {
	return {
		...host.board,
		write: (bytes) => {
			write(state, viewer, bytes)
		},
		drained: undefined,
		settle: undefined,
		whole_frame_due: () => whole_frame_due(state, viewer),
		size: () => state.size,
		open_url: async (url) => {
			await Promise.resolve()
			opened(viewer, url)
		},
		is_tty: true,
		color_depth: () => run_board_paint.RGB_COLOR_DEPTH,
		keys: keys_of(state, store_of(host, viewer, seat.stored), controls_of(viewer, state)),
		gather: async () => await host.shared.read(state),
		sleep: async (ms) => {
			await sleep(ms, undefined, { signal: state.ending.signal })
		},
		on_exit: ignore,
	}
}

// The theme the view starts in: the one its browser kept — none among them — else the launch's.
function theme_of(host: ViewHost, stored: Stored): Theme | undefined {
	if (stored.theme === undefined) return host.theme

	return stored.theme === '' ? undefined : stored.theme
}

// What the view's theme and its browser decide: its icons, and its sounds — the player that tells the
// browser, the cue played through it and a trill of its own in the theme's voice, looped by it.
function look_of(
	host: ViewHost,
	viewer: Viewer,
	theme: Theme | undefined,
): Pick<BoardPorts, 'icons' | 'player' | 'cue' | 'typing_sound'> {
	const player = run_board_serve_sound.player_of(viewer.send)
	const desk = run_board_sound_desk.desk_of(player)

	return {
		icons: run_board_icons.following(host.board.icons, host.theme, theme),
		player,
		cue: (name) => {
			run_board_sound_desk.played(desk, run_board_sound_player.cue_file(name))
		},
		typing_sound: run_board_sound_option.typing_sound_of(theme, player),
	}
}

// The view drawn until its socket closes. A view that fails otherwise — `watch` only returns by
// throwing — is told as a failed redraw is and its socket closed, so the page says so and starts a new
// view; the other views and the server draw on.
async function drawn(host: ViewHost, viewer: Viewer, state: ViewState, seat: Seat): Promise<void> {
	const theme = theme_of(host, seat.stored)
	const look = look_of(host, viewer, theme)

	try {
		await run_board_live.watch(
			{ ...ports_of(host, viewer, state, seat), ...look },
			theme,
			host.failed,
		)
	} catch (error) {
		if (!state.ending.signal.aborted) host.failed?.(error)
	} finally {
		viewer.close()
	}
}

function fresh(seat: Seat): ViewState {
	return {
		size: seat.size,
		stage: 'live',
		on_key: undefined,
		flip: undefined,
		show: undefined,
		toggle: undefined,
		ending: new AbortController(),
	}
}

// The view of `viewer`, drawing from here on: told its size first, then sent the bytes its board
// writes — the ones that enter the screen, then its frames.
function open(host: ViewHost, viewer: Viewer, seat: Seat): View {
	const state = fresh(seat)
	const { stored } = seat

	viewer.send(sized(seat.size))
	const theme = theme_of(host, stored) ?? ''

	said_state(viewer, { theme, demo: false, sound: sound_of(host, stored) })
	void drawn(host, viewer, state, seat)

	return {
		key: (chunk) => state.on_key?.(chunk),
		flip_sound: () => state.flip?.(),
		show_theme: (value) => state.show?.(value),
		toggle_demo: () => state.toggle?.(),
		// The size is said before the frames drawn at it, so the page resizes between the two.
		resize: (size) => {
			state.size = size
			viewer.send(sized(size))
		},
		close: () => {
			state.ending.abort()
		},
	}
}

const run_board_serve_view = { MAX_QUEUED_BYTES, SAVE_KIND, SIZE_KIND, open }

export { run_board_serve_view }
export type { Message, Seat, Stored, View, Viewer, ViewHost }
