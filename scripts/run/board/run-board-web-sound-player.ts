import { run_board_sound_cues, type CueName } from './run-board-sound-cues'
import type { Playing, StartHandlers } from './run-board-sound-player'
import { run_board_web_audio } from './run-board-web-audio'
import { run_board_sound_wav } from './run-board-web-sound-wav'

// joshuafolkken/kit#9182: the board's player in a browser, in place of `run-board-sound-player.ts`
// where the view is bundled for one (`scripts/build/build-board-web.ts`). It is the player the board's
// sound desk plays through (`run-board-sound-desk.ts` → `HOST`), so every sound the board makes — the
// events' and parts' scores, the trill's loop, the typed ends and the cues — is played here, by the page
// that draws it, with no message to or from the server. A sound is named by the key
// `run-board-web-sound-wav.ts` handed out; its samples are synthesized on the first play or warm.
//
// The browser does not say when a one-shot sound ends before it does: its `exit` is told as the audio
// reports the end, or at its `kill`.

const BEL = '\u{7}'

// A sound told to the page's audio: `kill` stops it where it still plays, and `exit` is told once — at
// once to a listener that comes after the end, as the audio ends a sound it drops (before the page's
// gesture) inside `play` itself, so the desk holding it still lets it go.
function begun(key: string, is_loop: boolean): Playing | undefined {
	const sound = run_board_sound_wav.sound_of(key)

	if (sound === undefined) return undefined
	const listeners: Array<() => void> = []
	let has_ended = false

	function end(): void {
		if (has_ended) return
		has_ended = true
		for (const listener of listeners) listener()
	}

	const stop = run_board_web_audio.play({ key, sound, is_loop, ended: end })

	return {
		on: (event, listener) => {
			if (event !== 'exit') return
			if (has_ended) listener()
			else listeners.push(listener)
		},
		unref: () => {
			// a browser's sound holds no process open
		},
		kill: () => {
			stop()
			end()
		},
	}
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

// A sound a coming frame may start, synthesized ahead of it.
function warm(file: string): void {
	run_board_sound_wav.sound_of(file)?.samples()
}

function cue_file(name: CueName): string | undefined {
	return run_board_sound_wav.cached_wav(name, run_board_sound_cues.CUES[name].notes)
}

const run_board_sound_player = {
	BEL,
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

export { type Playing, type StartHandlers } from './run-board-sound-player'
