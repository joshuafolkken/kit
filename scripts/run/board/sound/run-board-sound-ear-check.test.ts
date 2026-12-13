import { describe, expect, it } from 'vitest'
import { run_board_sound_ear_check, type Item, type Verdict } from './run-board-sound-ear-check'
import { run_board_sound_ear_fixture } from './run-board-sound-ear-fixture'
import type { Samples } from './run-board-sound-shape'

// `josh board:ear check`'s classing (joshuafolkken/kit#9624), on synthetic signals set either side of
// each boundary: a sine against a copy louder, later, detuned, slower to rise, noisier or with a short
// burst — the render aligned to the clip first.

const { SAMPLE_RATE, sine, noise } = run_board_sound_ear_fixture
const LENGTH = 24_000
const TONE_HZ = 1000
const TONE_BAND = 'band 920–1080 Hz'
const LEVEL = 'level overall'
const HIGH_HZ = 4000
const HIGH_BAND = 'band 3700–4400 Hz'
const HIGH_UNDER_DB = -20
const AIR_HZ = 13_000
const AIR_BAND = 'band 12000–15500 Hz'
const LOUDER_DB = 6
const OTHER_LINE_CENTS = 300
// A fade-in the tonal share reads past whole on (1.005): the share's overshoot, not a defect here.
const WHOLE_RAMP_MS = 30
const SHIFT_PER_SECOND = 20
const AIR = sine(AIR_HZ, LENGTH)
const MS_PER_SECOND = 1000
const DECIBEL_STEP = 20
const CENTS_PER_OCTAVE = 1200
const RAMP_MS = 20
const HISS = 0.01
const BURST_DB = 12
const PEAK_SPAN: [from: number, to: number] = [420, 480]
const TONE = sine(TONE_HZ, LENGTH)
// Two sharp stretches, each shorter than the pitch hold, split by a silent gap.
const APART_CENTS = 12
const APART_GAP: [from: number, to: number] = [230, 330]
const APART_SHARP: ReadonlyArray<readonly [from: number, to: number]> = [
	[200, 230],
	[330, 360],
]

function gain(signal: Samples, database: number): Samples {
	return signal.map((value) => value * 10 ** (database / DECIBEL_STEP))
}

// `signal` faded in over `ms`.
function ramp(signal: Samples, ms: number): Samples {
	const ramp_length = (ms / MS_PER_SECOND) * SAMPLE_RATE

	return signal.map((value, index) => value * Math.min(1, index / ramp_length))
}

// `signal` faded in and out over `RAMP_MS`, so its hard edges splatter no content up to 24 kHz and
// the clip's top band is its own.
function faded(signal: Samples): Samples {
	return ramp(ramp(signal, RAMP_MS).toReversed(), RAMP_MS).toReversed()
}

// The tone with white noise `database` over the clip's hiss.
function hissing(database: number): Samples {
	const hiss = gain(noise(LENGTH, HISS), database)

	return TONE.map((value, index) => value + (hiss[index] ?? 0))
}

// The tone `BURST_DB` louder inside each span of ms.
function burst(spans: ReadonlyArray<readonly [from: number, to: number]>): Samples {
	return TONE.map((value, index) => {
		const ms = (index / SAMPLE_RATE) * MS_PER_SECOND
		const inside = spans.some(([from, to]) => ms >= from && ms < to)

		return inside ? value * 10 ** (BURST_DB / DECIBEL_STEP) : value
	})
}

function in_span(ms: number, span: readonly [from: number, to: number]): boolean {
	return ms >= span[0] && ms < span[1]
}

// The tone, `APART_CENTS` sharp in each `APART_SHARP` span and silent over `APART_GAP`; its phase
// runs on through each change, so no edge splatters a line of its own.
function apart(): Samples {
	const sharp_hz = TONE_HZ * 2 ** (APART_CENTS / CENTS_PER_OCTAVE)
	let phase = 0

	return Float64Array.from({ length: LENGTH }, (_, index) => {
		const ms = (index / SAMPLE_RATE) * MS_PER_SECOND
		const hz = APART_SHARP.some((span) => in_span(ms, span)) ? sharp_hz : TONE_HZ

		phase += (2 * Math.PI * hz) / SAMPLE_RATE

		return in_span(ms, APART_GAP) ? 0 : Math.sin(phase)
	})
}

function verdict_of(clip: Samples, render: Samples, name: string): Verdict | undefined {
	const { items } = run_board_sound_ear_check.check(clip, render)

	return items.find((item) => item.name === name)?.verdict
}

// The tone with a quieter 4 kHz line `database` louder than the clip's.
function two_tone(database: number): Samples {
	const high = gain(sine(HIGH_HZ, LENGTH), HIGH_UNDER_DB + database)

	return TONE.map((value, index) => value + (high[index] ?? 0))
}

function judged(items: ReadonlyArray<Item>): Array<Item> {
	return items.filter((item) => item.verdict === 'audible' || item.verdict === 'borderline')
}

describe('run_board_sound_ear_check.check — alignment', () => {
	it('finds no difference between a signal and itself', () => {
		const { items } = run_board_sound_ear_check.check(TONE, TONE)

		expect(judged(items)).toStrictEqual([])
	})

	it('matches the overall level and reports the gain, unjudged: a capture is not the cue', () => {
		const { items } = run_board_sound_ear_check.check(TONE, gain(TONE, LOUDER_DB))
		const level = items.find((item) => item.name === LEVEL)

		expect(level?.verdict).toBe('unjudged')
		expect(level?.detail).toMatch(/^render shifted 0\.0 ms, gain -6\.0 dB to the clip/u)
		expect(judged(items)).toStrictEqual([])
	})

	it('reports no gain for a silent render: a side with no peak is not scaled', () => {
		const { items } = run_board_sound_ear_check.check(TONE, new Float64Array(LENGTH))

		expect(items.find((item) => item.name === LEVEL)?.detail).toMatch(/gain \+?0\.0 dB/u)
	})

	it('starts the render with the clip and reports the shift', () => {
		const late = Float64Array.from([...new Float64Array(SAMPLE_RATE / SHIFT_PER_SECOND), ...TONE])
		const { items } = run_board_sound_ear_check.check(TONE, late)

		expect(items.find((item) => item.name === LEVEL)?.detail).toMatch(/shifted -50\.0 ms/u)
		expect(judged(items).map((item) => item.name)).not.toContain(TONE_BAND)
	})

	it('skips the bands above the clip upload cut', () => {
		const airy = TONE.map((value, index) => value + (AIR[index] ?? 0))
		const { items } = run_board_sound_ear_check.check(faded(TONE), airy)

		expect(items.map((item) => item.name)).not.toContain(AIR_BAND)
	})

	it('skips the band the clip upload cut falls inside', () => {
		const louder_air = gain(AIR, BURST_DB)
		const clip = faded(TONE.map((value, index) => value + (AIR[index] ?? 0)))
		const render = TONE.map((value, index) => value + (louder_air[index] ?? 0))
		const { items } = run_board_sound_ear_check.check(clip, render)

		expect(items.map((item) => item.name)).not.toContain(AIR_BAND)
	})
})

describe('run_board_sound_ear_check.check — unjudged items', () => {
	it('pitch: a render holding another line than its clip shares none', () => {
		const other = sine(TONE_HZ * 2 ** (OTHER_LINE_CENTS / CENTS_PER_OCTAVE), LENGTH)
		const item = run_board_sound_ear_check
			.check(TONE, other)
			.items.find((entry) => entry.name === 'pitch')

		expect(item).toStrictEqual({ name: 'pitch', verdict: 'unjudged', detail: 'no shared line' })
	})

	it('noise: unmeasured where a tonal share reads whole', () => {
		const rising = ramp(TONE, WHOLE_RAMP_MS)
		const { items } = run_board_sound_ear_check.check(rising, rising)

		expect(items.find((item) => item.name === 'noise')).toStrictEqual({
			name: 'noise',
			verdict: 'unjudged',
			detail: 'tonal share reads whole: noise unmeasured',
		})
	})
})

describe('run_board_sound_ear_check.check — band level', () => {
	it.each([
		[1.5, 'inaudible'],
		[4.5, 'borderline'],
		[7.5, 'audible'],
	])('a 4 kHz line %f dB louder is %s against the 3 dB band JND', (database, verdict) => {
		expect(verdict_of(two_tone(0), two_tone(database), HIGH_BAND) ?? 'inaudible').toBe(verdict)
	})
})

describe('run_board_sound_ear_check.check — scalar items', () => {
	it.each([
		[5, 'inaudible'],
		[15, 'borderline'],
		[30, 'audible'],
	])('onset: a ramp %i ms longer is %s against the 10 ms JND', (longer, verdict) => {
		expect(verdict_of(ramp(TONE, RAMP_MS), ramp(TONE, RAMP_MS + longer), 'onset')).toBe(verdict)
	})

	it.each([
		[3, 'inaudible'],
		[15, 'borderline'],
		[20, 'audible'],
	])('noise: hiss %i dB louder is %s against the 6 dB JND', (database, verdict) => {
		expect(verdict_of(hissing(0), hissing(database), 'noise')).toBe(verdict)
	})

	it('noise: a render cleaner than its clip is inaudible, never a defect', () => {
		const { items } = run_board_sound_ear_check.check(hissing(0), hissing(-6))
		const item = items.find((entry) => entry.name === 'noise')

		expect(item?.verdict).toBe('inaudible')
		expect(item?.detail).toMatch(/cleaner, never a defect$/u)
	})
})

describe('run_board_sound_ear_check.check — series items', () => {
	it.each([
		[3, 'inaudible'],
		[8, 'borderline'],
		[15, 'audible'],
	])('pitch: %i cents sharp is %s against 5 cents held 50 ms', (cents, verdict) => {
		const sharp = sine(TONE_HZ * 2 ** (cents / CENTS_PER_OCTAVE), LENGTH)

		expect(verdict_of(TONE, sharp, 'pitch')).toBe(verdict)
	})

	it('pitch: two short sharp stretches split by a line-less gap never read as one held run', () => {
		expect(verdict_of(TONE, apart(), 'pitch')).not.toBe('audible')
	})

	it.each([
		['one 10 ms burst', [[200, 210]], 'borderline'],
		['one 30 ms burst', [[200, 230]], 'audible'],
		[
			'two separate 10 ms bursts',
			[
				[100, 110],
				[300, 310],
			],
			'audible',
		],
	] as const)('a band past 2× its JND for %s is %s', (_label, spans, verdict) => {
		// Both carry the same loud stretch, so the bursts leave the peak the gain match reads alone.
		expect(verdict_of(burst([PEAK_SPAN]), burst([PEAK_SPAN, ...spans]), TONE_BAND)).toBe(verdict)
	})
})

describe('run_board_sound_ear_check.lines', () => {
	it('prints the verdict counts, each item, then the ear features side by side', () => {
		const printed = run_board_sound_ear_check.lines(
			run_board_sound_ear_check.check(TONE, gain(TONE, LOUDER_DB)),
		)

		expect(printed[0]).toMatch(/^verdict: audible 0, borderline 0, inaudible \d+, unjudged 1$/u)
		expect(printed).toContain(
			"level overall: unjudged — render shifted 0.0 ms, gain -6.0 dB to the clip: a capture's gain is not the cue's",
		)
		expect(printed).toContain('length: 500 ms | 500 ms')
	})
})
