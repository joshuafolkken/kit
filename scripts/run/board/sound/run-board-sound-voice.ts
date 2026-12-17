import { run_board_sound_beat } from './run-board-sound-beat'
import { run_board_sound_click } from './run-board-sound-click'
import { run_board_sound_filter, type Band } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples, type Tone } from './run-board-sound-shape'

// A theme's voices as data (joshuafolkken/kit#8917): a sound is a run of tones, noise bursts, rests and
// samples a theme already renders, layered where several sound at once; a bed is a pulse train (and an
// optional drone) whose pitch and pace move across its length. Every voice is computed, none recorded.

const { length_of, mixed, noise, silence, silence_of, tone, SAMPLE_RATE } = run_board_sound_shape

type Segment =
	| { tone: Tone }
	// A noise burst, held to `band` where given (`run-board-sound-filter.ts`), else white.
	| { noise: { ms: number; decay_ms: number; seed: number; band?: Band } }
	| { rest: number }
	// Two segments sounding together, `weight` the share of the second (`run-board-sound-shape.ts`).
	| { mixed: { first: Segment; second: Segment; weight: number } }
	| { samples: () => Samples }

// A one-shot: its layers sound together, each a run of segments; `peak` is its loudest sample.
interface Sound {
	peak: number
	layers: ReadonlyArray<ReadonlyArray<Segment>>
}

// What a bed's pulse or drone sounds in: a wave at `hz` gliding to `to_hz`, or noise.
interface Voice {
	wave: Tone['wave'] | 'noise'
	hz: number
	to_hz: number
}

// A pulse train: `ms` pulses every `every_ms` easing to `to_every_ms`, every second one at `alt_hz`
// where given, each gap stretched or shrunk by up to half of `jitter`.
interface Pulse extends Voice {
	ms: number
	every_ms: number
	to_every_ms: number
	alt_hz?: number
	jitter?: number
}

// A bed: its pulse train and drone, `peak` its loudest, swelling from `from_gain` of it. A bed a theme
// computes itself gives its samples for a length as `own`, in place of both (joshuafolkken/kit#9137).
interface Bed {
	peak: number
	from_gain: number
	pulse?: Pulse | undefined
	drone?: Voice | undefined
	own?: ((ms: number) => Samples) | undefined
}

// How a part is added into a track: each sample scaled from its loudest `top` to `peak`, then at
// `gain` — in that order, so the sums are the ones a scaled copy of the part gave (joshuafolkken/kit#9402).
interface Level {
	gain: number
	peak: number
	top: number
}

const AS_IS: Level = { gain: 1, peak: 1, top: 1 }
const MS_PER_SECOND = 1000
const HALF = 0.5
const DRONE_SHARE = 0.5
const JITTER_SEED = 8917
const PULSE_DECAY_SHARE = 0.6
const EVERY_OTHER = 2
// The kept sounds' samples by their layers (`sound_samples`, `kept`): made, or read back from the
// sound store and still to be taken out of what was read.
const SAMPLES = new WeakMap<Sound['layers'], Samples | (() => Samples)>()
const KEPT = new WeakSet<Sound['layers']>()

// A noise segment's samples: white, or held to its band.
function noise_samples(spec: { ms: number; decay_ms: number; seed: number; band?: Band }): Samples {
	const white = noise(spec.ms, spec.decay_ms, spec.seed)

	return spec.band === undefined ? white : run_board_sound_filter.banded(white, spec.band)
}

function segment_samples(segment: Segment): Samples {
	if ('tone' in segment) return tone(segment.tone)
	if ('noise' in segment) return noise_samples(segment.noise)
	if ('samples' in segment) return segment.samples()
	if ('rest' in segment) return silence(segment.rest)
	const { first, second, weight } = segment.mixed

	return mixed(segment_samples(first), segment_samples(second), weight)
}

// `part` added into `out` from sample `start` at its `level`, cut at `out`'s end.
function add_into(out: Samples, part: Samples, start: number, level: Level = AS_IS): void {
	const end = Math.min(part.length, out.length - start)
	const { gain, peak, top } = level

	run_board_sound_beat.beat()

	for (let index = 0; index < end; index += 1) {
		out[start + index] = (out[start + index] ?? 0) + (((part[index] ?? 0) * peak) / top) * gain
	}
}

// A layer's segments added into `out` back to back, with no copy of the layer as a whole.
function add_layer(out: Samples, segments: ReadonlyArray<Samples>): void {
	let at = 0

	for (const segment of segments) {
		add_into(out, segment, at)
		at += segment.length
	}
}

// The layers summed.
function summed(sound_layers: Sound['layers']): Samples {
	const layers = sound_layers.map((layer) => layer.map((segment) => segment_samples(segment)))
	const out = silence_of(Math.max(0, ...layers.map((segments) => length_of(segments))))

	for (const segments of layers) add_layer(out, segments)

	return out
}

// A sound's samples: its layers summed — once per process for a sound kept (`kept`), every track that
// places it then reusing them. A copy of a kept sound at another peak (`{ ...sound, peak }`) shares
// its layers, so it is kept too. The samples are shared, so they are read-only: every reader adds them
// into its own track or maps them into a new array. Samples read back from the store are taken out of
// what was read the first time a track places them.
function sound_samples(sound: Sound): Samples {
	const known = SAMPLES.get(sound.layers)
	const samples = typeof known === 'function' ? known() : (known ?? summed(sound.layers))

	if (KEPT.has(sound.layers)) SAMPLES.set(sound.layers, samples)

	return samples
}

// `sound` kept in memory from here on (`run-board-sound-prime.ts`, which keeps them in the sound store
// too): its samples made now, or, where `stored` is given, read back from the store by it when a track
// first places them. Only the sounds a later new ROW or PROGRESS length places are, so the memo holds a
// few MB per theme, not every NOTICE's and part's materials, whose tracks render once and are cached.
// Layers made afresh per call are forgotten with them (weak collections), so it never grows with
// lengths.
function kept(sound: Sound, stored?: () => Samples): void {
	KEPT.add(sound.layers)
	if (stored === undefined) sound_samples(sound)
	else SAMPLES.set(sound.layers, stored)
}

// Whether `sound`'s samples are kept in memory (`kept`).
function is_kept(sound: Sound): boolean {
	return SAMPLES.has(sound.layers)
}

// One pulse at `share` (0 to 1) through the bed, its pitch moved along with it.
function pulse_at(pulse: Pulse, share: number, count: number): Samples {
	const base = pulse.hz + (pulse.to_hz - pulse.hz) * share
	const hz = pulse.alt_hz !== undefined && count % EVERY_OTHER === 1 ? pulse.alt_hz : base
	const decay_ms = pulse.ms * PULSE_DECAY_SHARE

	if (pulse.wave === 'noise') return noise(pulse.ms, decay_ms, JITTER_SEED + count)

	return tone({ hz, ms: pulse.ms, wave: pulse.wave, decay_ms })
}

function sample_at(ms: number): number {
	return Math.round((ms * SAMPLE_RATE) / MS_PER_SECOND)
}

// The pulse train across `ms`: each pulse written into the track where it starts.
function pulse_train(pulse: Pulse, ms: number): Samples {
	const out = silence(ms)
	const random = run_board_sound_click.seeded(JITTER_SEED)
	const at = { ms: 0, count: 0 }

	while (at.ms < ms) {
		const share = at.ms / ms
		const gap = pulse.every_ms + (pulse.to_every_ms - pulse.every_ms) * share

		add_into(out, pulse_at(pulse, share, at.count), sample_at(at.ms))
		at.ms += gap * (1 + (pulse.jitter ?? 0) * (random() - HALF))
		at.count += 1
	}

	return out
}

function drone_samples(drone: Voice, ms: number): Samples {
	if (drone.wave === 'noise') return noise(ms, ms * ms, JITTER_SEED)

	return tone({ hz: drone.hz, to_hz: drone.to_hz, ms, wave: drone.wave })
}

// A bed's voices `ms` long before it swells: its own samples, else its drone under its pulses — a
// fresh array each call, which `bed_samples` swells in place.
function bed_voices(bed: Bed, ms: number): Samples {
	if (bed.own !== undefined) return bed.own(ms)
	const pulses = bed.pulse === undefined ? silence(ms) : pulse_train(bed.pulse, ms)
	const drone = bed.drone === undefined ? silence(ms) : drone_samples(bed.drone, ms)
	const share = bed.drone === undefined ? 0 : DRONE_SHARE

	return run_board_sound_shape.mixed(pulses, drone, share)
}

// A bed `ms` long: its voices (`bed_voices`), swelling from `from_gain` to full.
function bed_samples(bed: Bed, ms: number): Samples {
	const both = bed_voices(bed, ms)
	const rise = 1 - bed.from_gain

	for (let index = 0; index < both.length; index += 1) {
		both[index] = (both[index] ?? 0) * (bed.from_gain + (rise * index) / both.length)
	}

	return both
}

// The bed reversed in pitch and pace: it sinks and slows.
function sinking(bed: Bed): Bed {
	const { pulse, drone } = bed
	const turned_pulse = pulse && {
		...pulse,
		hz: pulse.to_hz,
		to_hz: pulse.hz,
		every_ms: pulse.to_every_ms,
		to_every_ms: pulse.every_ms,
	}
	const turned_drone = drone && { ...drone, hz: drone.to_hz, to_hz: drone.hz }

	return { ...bed, pulse: turned_pulse, drone: turned_drone }
}

// Builders that keep a palette's rows short: a tone, a noise burst and a rest.
function beep(hz: number, ms: number, wave: Tone['wave'], more: Partial<Tone> = {}): Segment {
	return { tone: { hz, ms, wave, ...more } }
}

function hiss(ms: number, decay_ms: number, seed = JITTER_SEED): Segment {
	return { noise: { ms, decay_ms, seed } }
}

// A noise burst held to `band` (`run-board-sound-filter.ts`).
function band_hiss(band: Band, ms: number, decay_ms: number, seed: number): Segment {
	return { noise: { ms, decay_ms, seed, band } }
}

// `segment` at `level` of itself, so parts of one sound keep their measured levels beside each other.
function at_level(level: number, segment: Segment): Segment {
	return { samples: () => segment_samples(segment).map((value) => value * level) }
}

function rest(ms: number): Segment {
	return { rest: ms }
}

// Two segments sounding together: `weight` of the second, the rest of the first.
function mix(first: Segment, second: Segment, weight: number): Segment {
	return { mixed: { first, second, weight } }
}

// A sound of one layer: `segments` one after another, scaled to `peak`.
function one(peak: number, ...segments: Sound['layers'][number]): Sound {
	return { peak, layers: [segments] }
}

const run_board_sound_voice = {
	add_into,
	at_level,
	band_hiss,
	bed_samples,
	beep,
	hiss,
	is_kept,
	kept,
	mix,
	one,
	rest,
	sample_at,
	segment_samples,
	sinking,
	sound_samples,
}

export { run_board_sound_voice }
export type { Bed, Level, Pulse, Segment, Sound, Voice }
