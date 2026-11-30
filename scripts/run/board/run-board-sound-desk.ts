import { run_board_sound_latency } from './run-board-sound-latency'
import { run_board_sound_player, type Playing, type StartHandlers } from './run-board-sound-player'
import type { TypingSound } from './run-board-sound-typing'

// joshuafolkken/kit#9182: where a live board's sounds are played — the one port every sound it makes
// goes through. A board on a terminal plays them on this machine (`HOST`, the OS's player of
// `run-board-sound-player.ts`); a served board's browser plays them itself, through the bundle's own
// player (`run-board-web-sound-player.ts`). What is playing, what a frame ranked and the trills are
// kept per player, so one player's sounds never cut, outrank or hush another's.

// A player of WAV files by their path: `start` plays one once, `loop` until its `kill`; each tells
// `handlers` the sound playing, whose `exit` says it ended. `warm` is told a sound a coming frame may
// start, where the player can make it ready; `opening` is the wait for an output still opening, and
// `delay_ms` how late a sound is heard after it starts.
interface BoardPlayer {
	start: (file: string, handlers: StartHandlers) => void
	loop: (file: string, handlers: StartHandlers) => void
	stop_all: () => void
	close: () => void
	prepare: () => void
	opening: () => Promise<void> | undefined
	delay_ms: () => number
	warm?: ((file: string) => void) | undefined
}

// An event's or a part's sound playing, and its rank.
interface Held {
	child: Playing
	rank: number
}

// What one player is playing: the ranked sounds held until they end, the ones a frame ranked and has
// not started yet (joshuafolkken/kit#9087), and the boards' trills, hushed with the rest.
interface Desk {
	player: BoardPlayer
	held: Set<Held>
	pending: Array<{ file: string; rank: number }>
	trills: Set<Pick<TypingSound, 'hush'>>
}

// A typed end is part of the typing voice, so where no player starts it falls silent as the trill does,
// never ringing the bell a cue falls back to.
const QUIET: StartHandlers = {
	started: () => {
		// a one-shot sound is let go, never ended
	},
	failed: () => {
		// silent, as the trill is where no player starts
	},
}
// This machine's player, each method read as it is called.
const HOST: BoardPlayer = {
	start: (file, handlers) => {
		run_board_sound_player.start(file, handlers)
	},
	loop: (file, handlers) => {
		run_board_sound_player.loop(file, handlers)
	},
	stop_all: () => {
		run_board_sound_player.stop_all()
	},
	close: () => {
		run_board_sound_player.close()
	},
	prepare: () => {
		run_board_sound_player.prepare()
	},
	opening: (): Promise<void> | undefined => run_board_sound_player.opening(),
	delay_ms: () => run_board_sound_latency.delay_ms(),
	// A browser's player synthesizes a sound ahead of the frame that starts it.
	warm: (file) => {
		run_board_sound_player.warm(file)
	},
}
const DESKS = new WeakMap<BoardPlayer, Desk>()

// The desk of `player`, this machine's where a board names none.
function desk_of(player: BoardPlayer = HOST): Desk {
	const known = DESKS.get(player)

	if (known !== undefined) return known
	const desk: Desk = { player, held: new Set(), pending: [], trills: new Set() }

	DESKS.set(player, desk)

	return desk
}

// A sound played once and let go.
function played(desk: Desk, file: string | undefined): void {
	if (file !== undefined) desk.player.start(file, QUIET)
}

// Every sound the board started ended — each event's and part's, the trill's loop, the typed ends and the
// cues: an effect gave way to another on screen, or the board leaves (joshuafolkken/kit#8917).
function hush(desk: Desk): void {
	for (const trill of desk.trills) trill.hush?.()
	desk.player.stop_all()
	desk.held.clear()
	// a sound not yet started is dropped with them
	desk.pending.length = 0
}

// A started sound kept until it ends, so a cut can end it.
function holding(desk: Desk, rank: number): StartHandlers {
	return {
		started: (child) => {
			const held = { child, rank }

			desk.held.add(held)
			child.on('exit', () => desk.held.delete(held))
		},
		failed: QUIET.failed,
	}
}

// A sound by the effects' rules: under a higher sound playing or due it stays silent, as the lower
// effect shows its text alone; else every sound before it ends at once — none outranks it then — and
// it is due to start with the frame's `flush`, after the frame's typing.
function ranked(desk: Desk, file: string | undefined, rank: number): void {
	if (file === undefined || [...desk.held, ...desk.pending].some((held) => held.rank > rank)) return
	hush(desk)
	desk.pending.push({ file, rank })
}

// The sounds a frame ranked started, each held until it ends.
function flush(desk: Desk): void {
	for (const { file, rank } of desk.pending.splice(0)) {
		desk.player.start(file, holding(desk, rank))
	}
}

// A sound a coming frame may start, told to the player; the file as it came.
function warmed(desk: Desk, file: string | undefined): string | undefined {
	if (file !== undefined) desk.player.warm?.(file)

	return file
}

const run_board_sound_desk = { HOST, QUIET, desk_of, flush, hush, played, ranked, warmed }

export { run_board_sound_desk }
export type { BoardPlayer, Desk }
