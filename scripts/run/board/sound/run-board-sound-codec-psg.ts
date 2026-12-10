import type { Line, Measured } from './run-board-sound-codec-measured'
import { run_board_sound_codec_msx } from './run-board-sound-codec-msx'
import { run_board_sound_filter } from './run-board-sound-filter'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
import { run_board_sound_trace, type Knot } from './run-board-sound-trace'
import type { Sound } from './run-board-sound-voice'

// The MSX's sound chip, the PSG (AY-3-8910, 1.7897725 MHz / 16 = 111 861 Hz), so an MSX cue's data is
// the chip's own values (`run-board-sound-codec-console.ts` → the chip rule). A tone channel is a 50 %
// square at CLOCK / TP Hz, TP whole, rendered as its odd harmonics up to half the output rate, each cut
// per sample where it reaches it; its volume is 4-bit, 3 dB a step. The noise channel is a 17-bit LFSR
// (taps 0 and 3) clocked at CLOCK / NP Hz, NP whole, on the same volume steps. The output passes the
// MSX's output stage: a one-pole high-pass, its AC coupling, and a one-pole low-pass.

interface Tone {
	at: number
	pitch: ReadonlyArray<Knot>
	level: ReadonlyArray<Knot>
}

// The noise channel: its envelope knots (full scale 1), its loudest amplitude and its period NP.
interface Noise {
	knots: ReadonlyArray<Knot>
	peak: number
	period: number
}

// A cue on the chip: its tone channels, its noise channel and the output stage's corners in Hz (the AC
// coupling's high-pass, the low-pass).
interface Chip {
	tones: ReadonlyArray<Tone>
	noise: Noise
	high_pass: number
	low_pass: number
}

interface Lfsr {
	state: number
	due: number
}

const { SAMPLE_RATE, silence_of } = run_board_sound_shape
const { level_at, pitch_at } = run_board_sound_trace
const CLOCK = 111_861
// The chip's channels. The noise sounds on one of its own, its tone off in the mixer (a channel with
// both on sounds their AND, not their sum), so a chip plays at most two tones beside it.
const CHANNELS = 3
const VOLUME_TOP = 15
// Two volume steps an octave of amplitude: 3 dB a step.
const STEPS_PER_DOUBLING = 2
const LFSR_BITS = 17
const LFSR_TAP = 3
const MS_PER_SECOND = 1000
const SAMPLES_PER_MS = SAMPLE_RATE / MS_PER_SECOND
const DOUBLE = 2
const HALF_RATE = SAMPLE_RATE / DOUBLE
const TURN = DOUBLE * Math.PI
// The output stage's corners: fitted against E-9T5MpXftg (`CHIPS`), the low-pass by the clip's
// per-kHz band shape over 1-15 kHz (above, the upload's codec cuts it).
const HIGH_PASS = 400
const LOW_PASS = 14_000

// `level` on the chip's volume steps under the channel's full scale `top`: the nearest step, held at
// the top above it, silent below the lowest.
function volume(level: number, top: number): number {
	if (level <= 0) return 0
	const step = Math.min(
		VOLUME_TOP,
		VOLUME_TOP + Math.round(STEPS_PER_DOUBLING * Math.log2(level / top)),
	)

	return step <= 0 ? 0 : top * DOUBLE ** ((step - VOLUME_TOP) / STEPS_PER_DOUBLING)
}

// The pitch the chip plays for `hz`: the clock over the nearest whole period.
function tone_hz(hz: number): number {
	return CLOCK / Math.max(1, Math.round(CLOCK / hz))
}

// A square at `phase` whose fundamental is `hz`, its fundamental at 1: its odd harmonics under half the
// output rate, by the recurrence sin((k + 2)x) = 2 cos(2x) sin(kx) - sin((k - 2)x).
function square(phase: number, hz: number): number {
	const twice = DOUBLE * Math.cos(DOUBLE * phase)
	let previous = -Math.sin(phase)
	let current = Math.sin(phase)
	let sum = 0

	for (let multiple = 1; multiple * hz < HALF_RATE; multiple += DOUBLE) {
		sum += current / multiple
		;[previous, current] = [current, twice * current - previous]
	}

	return sum
}

function end_of(knots: ReadonlyArray<Knot>): number {
	return knots.at(-1)?.[0] ?? 0
}

function loudest(knots: ReadonlyArray<Knot>): number {
	return Math.max(...knots.map(([, level]) => level))
}

// A tone channel's full scale (volume 15): a high quantile of its sounding knots, not its single
// loudest, so a measured spike does not push the notes' held level onto a step boundary, where the
// measurement's ripple flips it a whole 3 dB step (the first note heard 3 dB under itself).
const FULL_SCALE_QUANTILE = 0.9

function full_scale(knots: ReadonlyArray<Knot>): number {
	const sounding = knots
		.map(([, level]) => level)
		.filter((level) => level > 0)
		.toSorted((low, high) => low - high)

	return sounding[Math.floor(sounding.length * FULL_SCALE_QUANTILE)] ?? loudest(knots)
}

// A tone channel added into `out`.
function tone_into(out: Samples, tone: Tone): void {
	const top = full_scale(tone.level)
	const start = Math.round(tone.at * SAMPLES_PER_MS)
	const end = Math.min(out.length, start + Math.round(end_of(tone.level) * SAMPLES_PER_MS))
	let phase = 0

	for (let index = start; index < end; index += 1) {
		const ms = (index - start) / SAMPLES_PER_MS
		const hz = tone_hz(pitch_at(tone.pitch, ms))

		phase += (TURN * hz) / SAMPLE_RATE
		out[index] = (out[index] ?? 0) + volume(level_at(tone.level, ms), top) * square(phase, hz)
	}
}

// The LFSR clocked on by `step` of its clock per output sample.
function clocked(lfsr: Lfsr, step: number): void {
	lfsr.due += step

	while (lfsr.due >= 1) {
		/* eslint-disable no-bitwise -- the chip's LFSR is a bit register */
		const feedback = (lfsr.state ^ (lfsr.state >> LFSR_TAP)) & 1

		lfsr.due -= 1
		lfsr.state = (lfsr.state >> 1) | (feedback << (LFSR_BITS - 1))
		/* eslint-enable no-bitwise */
	}
}

// The noise channel added into `out`.
function noise_into(out: Samples, noise: Noise): void {
	const top = loudest(noise.knots)
	const step = CLOCK / noise.period / SAMPLE_RATE
	const end = Math.min(out.length, Math.round(end_of(noise.knots) * SAMPLES_PER_MS))
	const lfsr = { state: 1, due: 0 }

	for (let index = 0; index < end; index += 1) {
		clocked(lfsr, step)
		const level = volume(level_at(noise.knots, index / SAMPLES_PER_MS), top) * noise.peak

		// eslint-disable-next-line no-bitwise -- the noise is the LFSR's low bit
		out[index] = (out[index] ?? 0) + ((lfsr.state & 1) === 1 ? level : -level)
	}
}

// The chip's output for `chip`, refused past the chip's channels.
function render(chip: Chip): Samples {
	if (chip.tones.length + 1 > CHANNELS) throw new Error(`the PSG has ${String(CHANNELS)} channels`)
	const ends = chip.tones.map((tone) => tone.at + end_of(tone.level))
	const ms = Math.max(end_of(chip.noise.knots), ...ends)
	const out = silence_of(Math.round(ms * SAMPLES_PER_MS))

	for (const tone of chip.tones) tone_into(out, tone)
	noise_into(out, chip.noise)

	return run_board_sound_filter.banded(out, { low_hz: chip.high_pass, high_hz: chip.low_pass })
}

// `chip` as a sound, its loudest sample at `peak`.
function sound_of(chip: Chip, peak: number): Sound {
	return { peak, layers: [[{ samples: (): Samples => render(chip) }]] }
}

// A measured MSX cue on the chip: `tones` of its lines as tone channels, its noise as the noise channel
// at `period` and `gain` of its measured level, through the AC coupling at `high_pass`.
function chip_of(
	measured: Measured,
	tones: ReadonlyArray<Line>,
	noise: Omit<Noise, 'knots'>,
): Chip {
	const { knots, peak } = measured.noise

	return {
		tones,
		noise: { knots, period: noise.period, peak: peak * noise.peak },
		high_pass: HIGH_PASS,
		low_pass: LOW_PASS,
	}
}

// Fitted against E-9T5MpXftg by octave-band envelope (scratch codec-psg `psg.ts`, 2026-12-09): the AC
// coupling at 400 Hz; the TRILL its fundamental alone as one channel (its odd lines are the square's
// own), noise at NP 6 a tenth of its measured level, 1.5 dB off the clip against the measured lines'
// 3.2. Decided, the user approved by ear 2026-12-09: SOUND 1 plays it.
const { TICK, TRILL } = run_board_sound_codec_msx
const TRILL_LINES = TRILL.lines.slice(0, 1)

// The TICK on the chip's three channels, refit against the clip's tick (`TICK`) by Bark band on a
// ten-millisecond grid (scratch tick3 `measure.ts`, 2026-12-10), every channel keyed at the clip's
// onset, which the measured lines' times lag: A the 700 Hz strike, held and let down; B the ring,
// opening on the clip's 8.4 kHz line, then the 5.1-5.5 kHz ring; C the noise at NP 6 a third of its
// measured level (the longer period's roll-off brings its top band down to the clip's), at full at
// once, at half once the strike is down and cut where the clip's tick ends. The measured 6.2 and
// 8.4 kHz lines past the ring's opening sit under the noise: dropping them moved no band 1 dB.
/* eslint-disable @typescript-eslint/no-magic-numbers -- a chip's register values are its numbers */
const TICK_STRIKE: Tone = {
	at: 0,
	pitch: [
		[0, 718],
		[15, 697],
	],
	level: [
		[0, 0.07],
		[10, 0.07],
		[15, 0.035],
		[20, 0.012],
		[25, 0],
	],
}
const TICK_RING: Tone = {
	at: 0,
	pitch: [
		[0, 8400],
		[9, 8400],
		[10, 5154],
		[15, 5352],
		[40, 5313],
		[45, 5471],
	],
	level: [
		[0, 0.04],
		[9, 0.04],
		[10, 0.042],
		[20, 0.065],
		[25, 0.062],
		[35, 0.02],
		[45, 0.009],
		[52, 0],
	],
}
const TICK_NOISE: Noise = {
	knots: [
		[0, 0],
		[1, 1],
		[16, 1],
		[20, 0.6],
		[50, 0.5],
		[52, 0],
	],
	period: 6,
	peak: TICK.noise.peak * 0.3,
}
/* eslint-enable @typescript-eslint/no-magic-numbers */
const TICK_CHIP: Chip = {
	tones: [TICK_STRIKE, TICK_RING],
	noise: TICK_NOISE,
	high_pass: HIGH_PASS,
	low_pass: LOW_PASS,
}
const CHIPS: ReadonlyMap<Measured, Chip> = new Map([
	[TRILL, chip_of(TRILL, TRILL_LINES, { period: 6, peak: 0.1 })],
	[TICK, TICK_CHIP],
])

// `tone` keyed on from silence, its volume rising to its first level over `ms`, its knots past that
// kept.
function keyed_over(tone: Tone, ms: number): Tone {
	const [, first = 0] = tone.level[0] ?? []

	return { ...tone, level: [[0, 0], [ms, first], ...tone.level.filter(([at]) => at > ms)] }
}

// SOUND 3's TICK, the experiment against SOUND 2's (`run-board-sound-codec.ts`): its tones keyed on
// over `TICK_KEY_ON_MS`, not at once. A tone switched on at full spreads its onset over the spectrum,
// the clip's tick heard heavy below its strike; keyed on, that band at the onset sits within the
// clip's own tick-to-tick spread (scratch tick11 `m.ts`, 2026-12-10).
const TICK_KEY_ON_MS = 2
const TICK_EXPERIMENT_CHIP: Chip = {
	...TICK_CHIP,
	tones: TICK_CHIP.tones.map((tone) => keyed_over(tone, TICK_KEY_ON_MS)),
}

const run_board_sound_codec_psg = { CHIPS, TICK_CHIP, TICK_EXPERIMENT_CHIP, render, sound_of }

export { run_board_sound_codec_psg }
export type { Chip }
