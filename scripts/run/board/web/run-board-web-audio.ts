/// <reference lib="dom" />
import type { Decoded } from '#scripts/run/board/sound/run-board-sound-wav'

// joshuafolkken/kit#9182: the browser's audio output for the board's sounds
// (`run-board-web-sound-player.ts`): each sound's samples made into a WebAudio buffer once and played,
// looped where asked, until its stop. A browser lets a page sound only after a key or a click in it;
// `unlock` is called inside one — the page's splash first — and a sound told before that is dropped,
// never queued to burst later. Where the browser has no audio at all, nothing sounds.

// One sound to play: the key its buffer is kept under, the sound, and who is told as it ends by itself.
interface Play {
	key: string
	sound: Decoded
	is_loop: boolean
	ended: () => void
}

interface AudioState {
	context: AudioContext | undefined
	is_allowed: boolean
	buffers: Map<string, AudioBuffer>
	playing: Set<AudioBufferSourceNode>
}

const FULL_SCALE = 32_768
// The fade a sound stopped mid-play ends through — the board's own `stop_all` cuts at once.
const FADE_SECONDS = 0.01
const STATE: AudioState = {
	context: undefined,
	is_allowed: false,
	buffers: new Map(),
	playing: new Set(),
}

// The page's one audio context, made on the first ask; none where the browser has no WebAudio.
function context_of(): AudioContext | undefined {
	if (STATE.context !== undefined) return STATE.context
	if ('AudioContext' in globalThis) STATE.context = new AudioContext()

	return STATE.context
}

// The context resumed; one the browser will not resume yet stays as it is, until the next gesture.
async function resumed(context: AudioContext): Promise<void> {
	try {
		await context.resume()
	} catch {
		// the next gesture asks again
	}
}

// Called inside a key, a click or a tap: the browser lets the page sound from then on.
function unlock(): void {
	const context = context_of()

	if (context === undefined) return
	STATE.is_allowed = true
	if (context.state !== 'running') void resumed(context)
}

// Whether the browser has not let the page sound yet; never where it has no audio at all.
function is_locked(): boolean {
	const context = context_of()

	return context !== undefined && context.state !== 'running'
}

// Told each time the browser lets the page sound, or stops letting it.
function on_change(listener: () => void): void {
	context_of()?.addEventListener('statechange', listener)
}

function buffer_of(context: AudioContext, heard: Play): AudioBuffer {
	const known = STATE.buffers.get(heard.key)

	if (known !== undefined) return known
	const { samples } = heard.sound
	const buffer = context.createBuffer(1, Math.max(1, samples.length), heard.sound.sample_rate)
	const channel = buffer.getChannelData(0)

	for (const [index, sample] of samples.entries()) channel[index] = sample / FULL_SCALE
	STATE.buffers.set(heard.key, buffer)

	return buffer
}

function nothing(): void {
	// a sound that never started has nothing to stop
}

function source_of(context: AudioContext, heard: Play, output: AudioNode): AudioBufferSourceNode {
	const source = context.createBufferSource()

	source.buffer = buffer_of(context, heard)
	source.loop = heard.is_loop
	source.connect(output)
	source.addEventListener('ended', () => {
		if (STATE.playing.delete(source)) heard.ended()
	})

	return source
}

// A sound stopped mid-play faded out over `FADE_SECONDS` rather than cut mid-wave, which clicks.
function faded(context: AudioContext, source: AudioBufferSourceNode, gain: GainNode): void {
	const now = context.currentTime

	gain.gain.setValueAtTime(1, now)
	gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)
	source.stop(now + FADE_SECONDS)
}

// The sound playing from now; what stops it. Before any gesture, or with no audio, it ends at once.
function play(given: Play): () => void {
	const context = context_of()

	if (context === undefined || !STATE.is_allowed) {
		given.ended()

		return nothing
	}

	const gain = context.createGain()
	const source = source_of(context, given, gain)

	gain.connect(context.destination)
	STATE.playing.add(source)
	source.start()

	return () => {
		if (STATE.playing.delete(source)) faded(context, source, gain)
	}
}

function stop_all(): void {
	for (const source of STATE.playing) source.stop()
	STATE.playing.clear()
}

const run_board_web_audio = { is_locked, on_change, play, stop_all, unlock }

export { run_board_web_audio }
export type { Play }
