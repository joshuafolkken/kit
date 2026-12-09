import { run_board_sound_codec_measured } from './run-board-sound-codec-measured'
import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import { run_board_sound_trace, type Knot, type Partial } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// A codec sound as its source played back (`JOSH_BOARD_CODEC_SOUND=2`), read off the same clips as the
// measured lines (`run-board-sound-codec-measured.ts`): each tonal voice one pitch track, one envelope,
// and each harmonic's level as a ratio to the envelope, knotted only where that ratio moves. What the
// PS1's playback adds is made by rule, never stored: a harmonic past half the voice's sample rate folds
// back under it, and each partial under that half has its image above it, as far above the half as the
// partial is under it, quieter the further down the partial lies (`IMAGE_POWER`). The noise is the
// part locked to the sound, the capture's own floor taken out, its envelope reaching 0. Computed, never
// recorded.

// A harmonic: its multiple of the voice's pitch (a fraction for a voice whose partials are not whole
// multiples) and its level ratio to the voice's envelope, knot by knot from the voice's start.
interface Harmonic {
	multiple: number
	ratio: ReadonlyArray<Knot>
}

// A tonal voice: from `at` ms into the sound, its pitch, its envelope (the clip's own amplitude, full
// scale 1) and its harmonics; where `rate` is given, the sample rate it plays at while its pitch is the
// first knot's, the rate moving with the pitch as a sample played slower or faster; where `imaged` is
// true too, each partial's image above half the rate (the call's ring has them within 3 dB of the
// rule; the dial's clip has none, 8-25 dB under it where read at all).
interface Voice {
	at: number
	pitch: ReadonlyArray<Knot>
	envelope: ReadonlyArray<Knot>
	harmonics: ReadonlyArray<Harmonic>
	rate?: number
	imaged?: boolean
}

// A source: its voices and the noise locked to it, each noise on an envelope of its own.
interface Source {
	voices: ReadonlyArray<Voice>
	noises: ReadonlyArray<BodyPart>
}

const { noise_of } = run_board_sound_codec_measured
const { tones_of } = run_board_sound_flux_body
const { level_at } = run_board_sound_trace
const { rest } = run_board_sound_voice
// An image's level against its partial's, by the share u of the rate the partial stands at:
// (u / (1 - u)) ** IMAGE_POWER, read on the call's ring (pEarkcns2rk, its images about 8 kHz at a
// 16 kHz rate; scratch codec-source, 2026-12-09).
const IMAGE_POWER = 2.55
// The board's own playback half rate: no partial is made at or above it.
const OUTPUT_TOP_HZ = 24_000
const HALF = 2

// Where harmonic `multiple` sounds on a voice whose rate is `rate_ratio` times its pitch: folded under
// half the rate, as a sample's partial past half its rate plays back; itself on a voice with no rate.
function folded(multiple: number, rate_ratio?: number): number {
	if (rate_ratio === undefined) return multiple
	const within = multiple % rate_ratio

	return within > rate_ratio / HALF ? rate_ratio - within : within
}

// The level of the image of a partial at `ratio`, against the partial's, on a voice whose rate is
// `rate_ratio` times its pitch.
function image_gain(ratio: number, rate_ratio: number): number {
	return (ratio / (rate_ratio - ratio)) ** IMAGE_POWER
}

// The knots' times both tracks share, sorted, none past the envelope's end.
function times_of(envelope: ReadonlyArray<Knot>, ratio: ReadonlyArray<Knot>): Array<number> {
	const end = envelope.at(-1)?.[0] ?? 0
	const times = new Set([...envelope, ...ratio].map(([ms]) => Math.min(ms, end)))

	return [...times].toSorted((first, second) => first - second)
}

// A harmonic's level knots: the envelope times its ratio, at `gain`, at every knot of either.
function levels_of(
	envelope: ReadonlyArray<Knot>,
	ratio: ReadonlyArray<Knot>,
	gain = 1,
): Array<Knot> {
	return times_of(envelope, ratio).map((ms) => [
		ms,
		level_at(envelope, ms) * level_at(ratio, ms) * gain,
	])
}

// A harmonic's partials on its voice: where it sounds, and its image above half the rate where the
// voice is imaged.
function harmonic_partials(harmonic: Harmonic, voice: Voice, rate_ratio?: number): Array<Partial> {
	const { envelope } = voice
	const ratio = folded(harmonic.multiple, rate_ratio)
	const own = { ratio, levels: levels_of(envelope, harmonic.ratio) }

	if (rate_ratio === undefined || voice.imaged !== true) return [own]
	const gain = image_gain(ratio, rate_ratio)

	return [own, { ratio: rate_ratio - ratio, levels: levels_of(envelope, harmonic.ratio, gain) }]
}

// The voice's rate as a multiple of its pitch, where it has a rate.
function rate_ratio_of(voice: Voice): number | undefined {
	const first = voice.pitch[0]?.[1]

	return first === undefined || voice.rate === undefined ? undefined : voice.rate / first
}

// Every partial a voice plays, none at or above the board's half rate at the voice's highest pitch.
function partials_of(voice: Voice): Array<Partial> {
	const rate_ratio = rate_ratio_of(voice)
	const top = Math.max(...voice.pitch.map(([, hz]) => hz))

	return voice.harmonics
		.flatMap((harmonic) => harmonic_partials(harmonic, voice, rate_ratio))
		.filter(({ ratio }) => ratio * top < OUTPUT_TOP_HZ)
}

function voice_layer(voice: Voice): Array<Segment> {
	return [rest(voice.at), tones_of(voice.pitch, partials_of(voice))]
}

// `source` as a sound, its loudest sample at `peak`: a layer per voice, one per noise.
function sound_of(source: Source, peak: number): Sound {
	return {
		peak,
		layers: [
			...source.voices.map((voice) => voice_layer(voice)),
			...source.noises.map((noise) => noise_of(noise)),
		],
	}
}

const run_board_sound_codec_source = {
	IMAGE_POWER,
	folded,
	image_gain,
	levels_of,
	partials_of,
	sound_of,
}

export { run_board_sound_codec_source }
export type { Harmonic, Source, Voice }
