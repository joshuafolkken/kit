import { run_board_sound_cue_file } from '#scripts/run/board/sound/run-board-sound-cue-file'
import type { CueName } from '#scripts/run/board/sound/run-board-sound-cues'
import type { Playing, StartHandlers } from '#scripts/run/board/sound/run-board-sound-player'
import { run_board_sound_wav, type Decoded } from '#scripts/run/board/sound/run-board-sound-wav'
import { run_board_web_audio } from './run-board-web-audio'
import { run_board_sound_store } from './run-board-web-sound-store'

// joshuafolkken/kit#9182: the board's player in a browser, in place of `run-board-sound-player.ts`
// where the view is bundled for one (`scripts/build/build-board-web.ts`). It is the player the board's
// sound desk plays through (`run-board-sound-desk.ts` → `HOST`), so every sound the board makes — the
// events' and parts' scores, the trill's loop, the typed ends and the cues — is played here, by the page
// that draws it, with no message to or from the server. A sound is named by the key the browser's store
// handed out (`run-board-web-sound-store.ts`): its WAV made by the page's sound worker
// (`run-board-web-sound-prepare.ts`), or kept from an earlier page and read from IndexedDB — a play
// that comes before that read waits for it.
//
// The browser does not say when a one-shot sound ends before it does: its `exit` is told as the audio
// reports the end, or at its `kill`.

// Each key's samples, decoded from its WAV once.
const DECODED = new Map<string, Decoded>()

function decoded_of(key: string, wav: Uint8Array): Decoded {
	const known = DECODED.get(key) ?? run_board_sound_wav.decoded(wav)

	DECODED.set(key, known)

	return known
}

async function after(ready: Promise<void>, then_start: () => void): Promise<void> {
	await ready
	then_start()
}

function not_started(): void {
	// a sound not started yet has nothing to stop
}

// A sound handed to the page's audio: who is told it ended, whether it has, and what stops it.
interface Held {
	listeners: Array<() => void>
	has_ended: boolean
	stop: () => void
}

// The sound ended, its listeners told once.
function ended(held: Held): void {
	if (held.has_ended) return
	held.has_ended = true
	for (const listener of held.listeners) listener()
}

// The sound `key` names started on the page's audio, unless it was killed first; ended at once where
// its WAV could not be read.
function go(key: string, is_loop: boolean, held: Held): void {
	if (held.has_ended) return
	const wav = run_board_sound_store.bytes_of(key)

	if (wav === undefined) {
		ended(held)

		return
	}

	const sound = decoded_of(key, wav)

	held.stop = run_board_web_audio.play({
		key,
		sound,
		is_loop,
		ended: () => {
			ended(held)
		},
	})
}

// A sound told to the page's audio, at once or once its WAV is read (`ready`): `kill` stops it where
// it still plays — or keeps it from starting — and `exit` is told once, at once to a listener that
// comes after the end, as the audio ends a sound it drops (before the page's gesture) inside `play`
// itself, so the desk holding it still lets it go.
function sound_playing(key: string, is_loop: boolean, ready?: Promise<void>): Playing {
	const held: Held = { listeners: [], has_ended: false, stop: not_started }

	function begin_now(): void {
		go(key, is_loop, held)
	}

	if (ready === undefined) begin_now()
	else void after(ready, begin_now)

	return {
		on: (event, listener) => {
			if (event !== 'exit') return
			if (held.has_ended) listener()
			else held.listeners.push(listener)
		},
		unref: () => {
			// a browser's sound holds no process open
		},
		kill: () => {
			held.stop()
			ended(held)
		},
	}
}

// The sound `key` names playing; none for a key the store does not hold.
function begun(key: string, is_loop: boolean): Playing | undefined {
	if (run_board_sound_store.bytes_of(key) !== undefined) return sound_playing(key, is_loop)
	if (!run_board_sound_store.has(key)) return undefined

	return sound_playing(key, is_loop, run_board_sound_store.when_loaded(key))
}

function started(key: string, is_loop: boolean, handlers: StartHandlers): void {
	const playing = begun(key, is_loop)

	if (playing === undefined) handlers.failed()
	else handlers.started(playing)
}

function start(file: string, handlers: StartHandlers): void {
	started(file, false, handlers)
}

function loop(file: string, handlers: StartHandlers): void {
	started(file, true, handlers)
}

function stop_all(): void {
	run_board_web_audio.stop_all()
}

function nothing(): undefined {
	// a browser has no player process to open, wait for or close
}

// A sound a coming frame may start: made by the page's worker (`run-board-web-sound-prepare.ts`), its
// WAV read ahead here where the store kept it from an earlier page.
function warm(file: string): void {
	run_board_sound_store.used(file)
}

// A cue's WAV as the store holds it, never made on the page (`run-board-sound-cue-file.ts`); none —
// silent — where it is not stored.
function cue_file(name: CueName): string | undefined {
	return run_board_sound_cue_file.stored(name)
}

const run_board_sound_player = {
	close: stop_all,
	cue_file,
	loop,
	opening: nothing,
	prepare: nothing,
	start,
	stop_all,
	warm,
}

export { run_board_sound_player }

export { type Playing, type StartHandlers } from '#scripts/run/board/sound/run-board-sound-player'
