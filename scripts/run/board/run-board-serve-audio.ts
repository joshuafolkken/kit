import { run_board_serve_sound } from './run-board-serve-sound'

// joshuafolkken/kit#9182: the page's side of a served board's sounds — the script that plays what its
// view names (`run-board-serve-sound.ts`). A `play` names a sound by its file's name in the server's
// cache; the page fetches it once from `/sound/<name>`, decodes it once and plays it with WebAudio,
// looped where the message says so, until its `stop`. A `warm` fetches and decodes ahead. Sounds
// overlap as they do on a terminal; which one cuts which is the board's to say, by `stop`.
//
// A browser lets a page sound only after a key or a click in it: the first one unlocks the audio, with
// nothing for the person to do, and a sound told before that is dropped — never queued to burst later.
// A sound still being fetched as its `stop` arrives is not started; one that arrives late starts late
// and plays whole. Every sound ends with the socket: the view that named it is gone.

const AUDIO_SCRIPT = `
const board_audio = (() => {
	const Context = window.AudioContext ?? window.webkitAudioContext
	const context = Context === undefined ? undefined : new Context()
	const decoded = new Map()
	const playing = new Map()
	const stopped = new Set()
	const MAX_STOPPED = 256
	let allowed

	// Called inside a key, a click or a tap — the page's splash first: the browser lets the page sound
	// from then on. A sound told while the audio is still coming up waits for it.
	function unlock() {
		if (context === undefined) return
		allowed = context.state === 'running' ? Promise.resolve() : context.resume()
		allowed.catch(() => undefined)
	}

	// Fetched and decoded once a page; a failure is forgotten, so the next play asks again.
	function buffer_of(key) {
		if (!decoded.has(key)) {
			const loading = fetch('${run_board_serve_sound.SOUND_PATH}' + encodeURIComponent(key))
				.then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
				.then((bytes) => context.decodeAudioData(bytes))

			loading.catch(() => decoded.delete(key))
			decoded.set(key, loading)
		}

		return decoded.get(key)
	}

	function start(message, buffer) {
		if (stopped.delete(message.id)) return
		const source = context.createBufferSource()

		source.buffer = buffer
		source.loop = message.loop === true
		source.connect(context.destination)
		source.addEventListener('ended', () => {
			if (playing.get(message.id) === source) playing.delete(message.id)
		})
		playing.set(message.id, source)
		source.start()
	}

	// Before any gesture a sound is dropped, never queued to burst later.
	function play(message) {
		if (context === undefined || allowed === undefined) return
		Promise.all([buffer_of(message.key), allowed]).then(([buffer]) => start(message, buffer), () => undefined)
	}

	function stop(id) {
		const source = playing.get(id)

		if (source === undefined) {
			if (stopped.size >= MAX_STOPPED) stopped.clear()
			stopped.add(id)

			return
		}

		playing.delete(id)
		source.stop()
	}

	function silence() {
		for (const id of [...playing.keys()]) stop(id)
	}

	function take(message) {
		if (context === undefined || typeof message.key !== 'string' && message.op !== 'stop') return
		if (message.op === 'play') play(message)
		else if (message.op === 'stop') stop(message.id)
		else if (message.op === 'warm') buffer_of(message.key).catch(() => undefined)
	}

	// Whether the browser has not let the page sound yet; never where it has no audio at all.
	function is_locked() {
		return context !== undefined && context.state !== 'running'
	}

	// Told each time the browser lets the page sound, or stops letting it.
	function on_change(listener) {
		context?.addEventListener('statechange', listener)
	}

	addEventListener('keydown', unlock, true)
	addEventListener('pointerdown', unlock, true)

	return { take, silence, unlock, is_locked, on_change }
})()
`

const run_board_serve_audio = { AUDIO_SCRIPT }

export { run_board_serve_audio }
