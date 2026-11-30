import { statSync } from 'node:fs'
import path from 'node:path'
import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { unref_timer } from '#scripts/lib/unref-timer'
import { usage_state_path } from '#scripts/usage/usage-state-path'
import type { BoardPlayer } from './run-board-sound-desk'
import type { Playing, StartHandlers } from './run-board-sound-player'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#9182: a served board's view plays its sounds in its browser. The sounds are the
// terminal board's own — rendered by the same synth into the same cache of WAV files
// (`run-board-sound-wav.ts`) — and this player, the view's `BoardPlayer` (`run-board-sound-desk.ts`),
// tells the view's socket which to play and stop instead of starting the OS's player: nothing sounds
// on the server's machine. A sound is named by its file's name in the cache, which carries a digest of
// what it is; the page fetches it once from `/sound/<name>` and plays it with WebAudio
// (`run-board-serve-audio.ts`), so no audio rides the socket the frames do.
//
// The browser does not say when a sound ends: one played once is taken to end as its length runs out,
// which is what the board's ranking of sounds reads; a loop ends at its `kill`.

type Send = (message: string) => void

// What the player has started and not ended, each by its id, and the names it told the page to fetch.
interface PlayerState {
	send: Send
	next: number
	playing: Map<number, () => void>
	warmed: Set<string>
}

const SOUND_KIND = 'sound'
const SOUND_PATH = '/sound/'
// A sound's name as the cache writes it: `<name>-<digest>.wav`, no directory in it.
const SOUND_NAME = /^[\da-z][\da-z-]{0,120}\.wav$/u
const BYTES_PER_SAMPLE = 2

function said(state: PlayerState, op: string, fields: Readonly<Record<string, unknown>>): void {
	state.send(JSON.stringify({ type: SOUND_KIND, op, ...fields }))
}

// How long a WAV of the cache plays: its samples after the header, at the rate the header records;
// none where it cannot be read, so the sound is taken to have ended at once.
function length_ms(file: string): number {
	try {
		const samples = (statSync(file).size - run_board_sound_wav.HEADER_BYTES) / BYTES_PER_SAMPLE

		return (samples / run_board_sound_wav.rate_of(file)) * MS_PER_SECOND
	} catch {
		return 0
	}
}

// The sound ended on the server's side: forgotten and every `exit` listener told, once — its length
// running out after a `kill` tells no one again.
function ender(state: PlayerState, id: number, listeners: ReadonlyArray<() => void>): () => void {
	return () => {
		if (!state.playing.delete(id)) return
		for (const listener of listeners) listener()
	}
}

function nothing(): undefined {
	// a browser has no player process to let go, and no output to open or wait for
}

// A sound told to the page, as the player of a terminal board hands back one it started: `kill` stops
// it in the browser where it still plays.
function begun(state: PlayerState, file: string, is_loop: boolean): Playing {
	state.next += 1
	const id = state.next
	const listeners: Array<() => void> = []
	const end = ender(state, id, listeners)

	function kill(): void {
		if (state.playing.has(id)) said(state, 'stop', { id })
		end()
	}

	state.playing.set(id, kill)
	said(state, 'play', { id, key: path.basename(file), loop: is_loop })
	if (!is_loop) unref_timer.detached(setTimeout(end, length_ms(file)))

	return {
		on: (event, listener) => {
			if (event === 'exit') listeners.push(listener)
		},
		unref: nothing,
		kill,
	}
}

function stop_all(state: PlayerState): void {
	for (const kill of state.playing.values()) kill()
}

// The page is told once of each sound a coming frame may start, so it is fetched before it plays.
function warm(state: PlayerState, file: string): void {
	const key = path.basename(file)

	if (state.warmed.has(key)) return
	state.warmed.add(key)
	said(state, 'warm', { key })
}

// The player of one view, its messages sent by `send`. A browser has no output to open or wait for,
// and how late it sounds is not known here.
function player_of(send: Send): BoardPlayer {
	const state: PlayerState = { send, next: 0, playing: new Map(), warmed: new Set() }

	function start(is_loop: boolean): (file: string, handlers: StartHandlers) => void {
		return (file, handlers) => {
			handlers.started(begun(state, file, is_loop))
		}
	}

	return {
		start: start(false),
		loop: start(true),
		stop_all: () => {
			stop_all(state)
		},
		close: () => {
			stop_all(state)
		},
		prepare: nothing,
		opening: nothing,
		delay_ms: () => 0,
		warm: (file) => {
			warm(state, file)
		},
	}
}

// The cache's file a request path names, none where it is not a sound's path or the name is not one the
// cache writes — so no path of the client's own is ever opened.
function file_of(request_path: string): string | undefined {
	if (!request_path.startsWith(SOUND_PATH)) return undefined
	const name = request_path.slice(SOUND_PATH.length)

	return SOUND_NAME.test(name) ? path.join(usage_state_path.sounds(), name) : undefined
}

const run_board_serve_sound = { SOUND_KIND, SOUND_PATH, file_of, length_ms, player_of }

export { run_board_serve_sound }
