import { run_board_sound_ear_bands } from './run-board-sound-ear-bands'
import { run_board_sound_ear_fft, type Band } from './run-board-sound-ear-fft'
import { run_board_sound_ear_lines, type TrackPoint } from './run-board-sound-ear-lines'
import { run_board_sound_ear_shape } from './run-board-sound-ear-shape'
import type { Samples } from './run-board-sound-shape'

// `josh board:ear check` (joshuafolkken/kit#9624): a cue's render against its clip, each item classed
// by [check](theme-sound-check.md) → "Stop on audibility" — audible (past 2× its JND, held or
// repeating), borderline (1–2×) or inaudible — beside the ear features the check reports
// ("Before the user listens"). The measures are `josh board:ear`'s; this module only classes them.

// `unjudged`: measured and reported, but a capture cannot judge it (a capture's gain, a line only
// one side holds, a noise share the tracker cannot read).
type Verdict = 'audible' | 'borderline' | 'inaudible' | 'unjudged'

interface Item {
	name: string
	verdict: Verdict
	detail: string
}

interface Feature {
	name: string
	clip: string
	render: string
}

interface Check {
	items: Array<Item>
	features: Array<Feature>
}

// The render moved onto the clip: shifted so the attacks start together, scaled to the clip's level
// ([fit](theme-sound-fit.md) → time and level before comparing).
interface Alignment {
	shift_ms: number
	gain_db: number
	samples: Samples
}

// A measure over time: its JND, its step and how long a miss must hold to count at all.
interface SeriesRule {
	jnd: number
	step_ms: number
	hold_ms: number
}

type Shape = ReturnType<typeof run_board_sound_ear_shape.shape>

interface Reading {
	samples: Samples
	points: Array<TrackPoint>
	shape: Shape
}

const { at, decibels, samples_of } = run_board_sound_ear_fft
const { BARK_BANDS, BAND_JND_DB, MAP_STEP_MS } = run_board_sound_ear_bands
const VERDICTS: ReadonlyArray<Verdict> = ['audible', 'borderline', 'inaudible', 'unjudged']
const SILENT_DB = decibels(0)
const DECIBEL_BASE = 10
const DECIBEL_STEP = 20
const PITCH_JND_CENTS = 5
// Two tracked lines within this many cents are the same line; farther apart, each holds its own.
const SAME_LINE_CENTS = 100
// The clip's upload cut: its top band within this range; bands above it hold nothing to compare.
const CUT_RANGE_DB = 60
const PEAK_WINDOW_MS = 50
const ONSET_JND_MS = 10
const TAIL_JND_MS = 20
const TAIL_JND_SHARE = 0.1
const NOISE_JND_DB = 6
const AUDIBLE_MULTIPLE = 2
const AUDIBLE_HOLD_MS = 30
const REPEATS = 2
const DIGITS = 1
const SHARE_DIGITS = 3
const RANGE_DB = 40
const BAND_RULE: SeriesRule = { jnd: BAND_JND_DB, step_ms: MAP_STEP_MS, hold_ms: MAP_STEP_MS }
const PITCH_RULE: SeriesRule = {
	jnd: PITCH_JND_CENTS,
	step_ms: run_board_sound_ear_lines.TRACK_STEP_MS,
	hold_ms: 50,
}

function fixed(value: number, digits = DIGITS): string {
	return value.toFixed(digits)
}

function signed(value: number, unit: string): string {
	return `${value > 0 ? '+' : ''}${fixed(value)} ${unit}`
}

function scalar_verdict(miss: number, jnd: number): Verdict {
	const size = Math.abs(miss)

	if (size > AUDIBLE_MULTIPLE * jnd) return 'audible'

	return size > jnd ? 'borderline' : 'inaudible'
}

// The lengths in steps of the runs of `misses` past `threshold` by size.
function runs(misses: ReadonlyArray<number>, threshold: number): Array<number> {
	return misses
		.map((miss) => (Math.abs(miss) > threshold ? 'x' : ' '))
		.join('')
		.split(' ')
		.filter((run) => run.length > 0)
		.map((run) => run.length)
}

// The runs past `threshold` that hold for the rule's `hold_ms`, in ms.
function held_ms(
	misses: ReadonlyArray<number>,
	threshold: number,
	rule: SeriesRule,
): Array<number> {
	return runs(misses, threshold)
		.map((steps) => steps * rule.step_ms)
		.filter((ms) => ms >= rule.hold_ms)
}

// Audible past 2× the JND for `AUDIBLE_HOLD_MS` or repeating; borderline past 1× the JND.
function series_verdict(misses: ReadonlyArray<number>, rule: SeriesRule): Verdict {
	const loud = held_ms(misses, AUDIBLE_MULTIPLE * rule.jnd, rule)

	if (loud.some((ms) => ms >= AUDIBLE_HOLD_MS) || loud.length >= REPEATS) return 'audible'

	return held_ms(misses, rule.jnd, rule).length > 0 ? 'borderline' : 'inaudible'
}

function level_database(samples: Samples): number {
	const power = samples.reduce((sum, value) => sum + value * value, 0)

	return decibels(power / Math.max(1, samples.length))
}

// The level of the loudest `PEAK_WINDOW_MS` window, stepped by `MAP_STEP_MS`; a shorter signal reads whole.
function peak_database(samples: Samples): number {
	const window = samples_of(PEAK_WINDOW_MS)
	const step = Math.max(1, samples_of(MAP_STEP_MS))
	const starts = Math.max(1, Math.floor((samples.length - window) / step) + 1)

	return Math.max(
		...Array.from({ length: starts }, (_, index) =>
			level_database(samples.subarray(index * step, index * step + window)),
		),
	)
}

// `render` moved by `shift` samples: later behind silence, earlier by dropping its front.
function shifted(render: Samples, shift: number): Samples {
	if (shift < 0) return render.slice(-shift)

	const moved = new Float64Array(render.length + shift)

	moved.set(render, shift)

	return moved
}

// `render` started with `clip`'s attack and scaled to its loudest window: theme-sound-fit.md matches
// "a level below each cue's own peak, never raw power over the whole cue".
function aligned(clip: Samples, render: Samples): Alignment {
	const shift_ms =
		run_board_sound_ear_shape.shape(clip).attack.start_ms -
		run_board_sound_ear_shape.shape(render).attack.start_ms
	const moved = shifted(render, samples_of(shift_ms))
	const clip_peak = peak_database(clip)
	const render_peak = peak_database(moved)
	// A silent side has no peak to match: its gain would read as the power floor, so nothing is scaled.
	const gain = Math.min(clip_peak, render_peak) <= SILENT_DB ? 0 : clip_peak - render_peak
	const factor = DECIBEL_BASE ** (gain / DECIBEL_STEP)

	return { shift_ms, gain_db: gain, samples: moved.map((value) => value * factor) }
}

// The overall level is matched, not judged: a capture's gain is not the cue's.
function level_item(alignment: Alignment): Item {
	const shift = signed(alignment.shift_ms, 'ms')
	const gain = signed(alignment.gain_db, 'dB')

	return {
		name: 'level overall',
		verdict: 'unjudged',
		detail: `render shifted ${shift}, gain ${gain} to the clip: a capture's gain is not the cue's`,
	}
}

// A band's item over its cells' render − clip misses; undefined when every cell is under the floor.
function band_item(misses: ReadonlyArray<number>, band: Band): Item | undefined {
	const sizes = misses.map((miss) => Math.abs(miss))
	const worst = Math.max(0, ...sizes)
	const row = sizes.indexOf(worst)

	if (worst === 0) return undefined

	return {
		name: `band ${String(band[0])}–${String(band[1])} Hz`,
		verdict: series_verdict(misses, BAND_RULE),
		detail: `worst ${signed(at(misses, row), 'dB')} at ${String(row * MAP_STEP_MS)} ms (JND ${String(BAND_JND_DB)} dB)`,
	}
}

// A band's render − clip misses, a noise band's kept only where the render is louder.
function kept_misses(
	difference: ReadonlyArray<Array<number>>,
	column: number,
	noisy: boolean | undefined,
): Array<number> {
	const misses = difference.map((row) => at(row, column))

	return noisy === true ? misses.map((miss) => Math.max(0, miss)) : misses
}

// Each Bark band wholly under the clip's upload cut with a cell over the floor (theme-sound-fit.md:
// compare only below the cut); a render quieter than a clip's noise band is cleaner, never a defect.
function band_items(clip: Reading, render: Reading): Array<Item> {
	const difference = run_board_sound_ear_bands.map_difference(clip.samples, render.samples)
	const noisy = run_board_sound_ear_bands.noise_bands(clip.samples)
	const cut_hz = run_board_sound_ear_bands.top_band(clip.samples, CUT_RANGE_DB).top_hz

	const items = BARK_BANDS.map((band, column) =>
		band[1] <= cut_hz ? band_item(kept_misses(difference, column, noisy[column]), band) : undefined,
	)

	return items.filter((item) => item !== undefined)
}

// The render's pitch less the clip's in cents, step by step over the clip's track; undefined at a
// step either side holds no line, so two short misses apart never read as one held run.
function pitch_pairs(
	clip: ReadonlyArray<TrackPoint>,
	render: ReadonlyArray<TrackPoint>,
): Array<number | undefined> {
	const render_hz = new Map(render.map((point) => [point.at_ms, point.hz]))
	const clip_hz = new Map(clip.map((point) => [point.at_ms, point.hz]))
	const last_ms = Math.max(0, ...clip.map((point) => point.at_ms))
	const steps = Math.floor(last_ms / PITCH_RULE.step_ms) + 1

	return Array.from({ length: steps }, (_, step) => {
		const at_ms = step * PITCH_RULE.step_ms
		const hz = render_hz.get(at_ms)
		const reference = clip_hz.get(at_ms)

		return hz === undefined || reference === undefined
			? undefined
			: run_board_sound_ear_lines.cents(hz, reference)
	})
}

function is_same_line(cents: number | undefined): cents is number {
	return cents !== undefined && Math.abs(cents) <= SAME_LINE_CENTS
}

// Pitch compared only where both hold the same line; elsewhere each holds its own, a feature.
function pitch_item(clip: Reading, render: Reading): Item {
	const pairs = pitch_pairs(clip.points, render.points)

	if (pairs.every((cents) => !is_same_line(cents))) {
		return { name: 'pitch', verdict: 'unjudged', detail: 'no shared line' }
	}

	const misses = pairs.map((cents) => (is_same_line(cents) ? cents : 0))
	const worst = Math.max(0, ...misses.map((miss) => Math.abs(miss)))
	const jnd = `JND ${String(PITCH_JND_CENTS)} cents held ${String(PITCH_RULE.hold_ms)} ms`

	return {
		name: 'pitch',
		verdict: series_verdict(misses, PITCH_RULE),
		detail: `worst ${fixed(worst)} cents (${jnd})`,
	}
}

function ms_item(name: string, miss: number, jnd: number): Item {
	return {
		name,
		verdict: scalar_verdict(miss, jnd),
		detail: `render − clip ${signed(miss, 'ms')} (JND ${fixed(jnd)} ms)`,
	}
}

// The onset (the attack's rise) and the length with its tail; the attack's start is where the clip
// was cut, so it is a feature, not an item.
function shape_items(clip: Reading, render: Reading): Array<Item> {
	const tail_jnd = Math.max(TAIL_JND_MS, TAIL_JND_SHARE * clip.shape.length_ms)

	return [
		ms_item('onset', render.shape.attack.rise_ms - clip.shape.attack.rise_ms, ONSET_JND_MS),
		ms_item('length', render.shape.length_ms - clip.shape.length_ms, tail_jnd),
	]
}

// The level of the part of `reading` that is not held lines.
function noise_database(reading: Reading): number {
	return level_database(reading.samples) + decibels(1 - reading.shape.tonal_share)
}

// Unmeasured where a tonal share reads whole: no part is left to call noise.
function noise_item(clip: Reading, render: Reading): Item {
	if (Math.max(clip.shape.tonal_share, render.shape.tonal_share) >= 1) {
		return {
			name: 'noise',
			verdict: 'unjudged',
			detail: 'tonal share reads whole: noise unmeasured',
		}
	}

	const miss = noise_database(render) - noise_database(clip)
	const difference = `render − clip ${signed(miss, 'dB')}`

	if (miss <= 0) {
		return { name: 'noise', verdict: 'inaudible', detail: `${difference}: cleaner, never a defect` }
	}

	return {
		name: 'noise',
		verdict: scalar_verdict(miss, NOISE_JND_DB),
		detail: `${difference} (JND ${String(NOISE_JND_DB)} dB)`,
	}
}

function pitch_feature(points: ReadonlyArray<TrackPoint>): string {
	const sweep = run_board_sound_ear_lines.sweep(points)

	if (sweep === undefined) return 'no held line'

	return `${fixed(sweep.start_hz)} → ${fixed(sweep.end_hz)} Hz, FM ${fixed(sweep.fm_depth_cents)} cents`
}

// The ear features of one signal, by name: pitch and its movement, attack, length, timbre.
function feature_values(reading: Reading): Array<[string, string]> {
	const { attack, length_ms, tonal_share } = reading.shape
	const top = run_board_sound_ear_bands.top_band(reading.samples, RANGE_DB)
	const peaks = run_board_sound_ear_bands.long_peaks(reading.samples, RANGE_DB)

	return [
		['pitch', pitch_feature(reading.points)],
		['attack', `starts ${String(attack.start_ms)} ms, rises in ${String(attack.rise_ms)} ms`],
		['length', `${String(length_ms)} ms`],
		['tonal share', fixed(tonal_share, SHARE_DIGITS)],
		[`top within ${String(RANGE_DB)} dB`, `${String(top.top_hz)} Hz`],
		[`long-window lines within ${String(RANGE_DB)} dB`, String(peaks.length)],
	]
}

function reading_of(samples: Samples): Reading {
	return {
		samples,
		points: run_board_sound_ear_lines.track(samples),
		shape: run_board_sound_ear_shape.shape(samples),
	}
}

// `render` against `clip`, aligned to it first: the classed items and the ear features of both.
function check(clip: Samples, render: Samples): Check {
	const alignment = aligned(clip, render)
	const heard = reading_of(clip)
	const made = reading_of(alignment.samples)
	const items = [
		level_item(alignment),
		...[band_items, pitch_item, shape_items, noise_item].flatMap((item) => item(heard, made)),
	]
	const render_values = feature_values(made)
	const features = feature_values(heard).map(([name, value], index) => ({
		name,
		clip: value,
		render: render_values[index]?.[1] ?? '',
	}))

	return { items, features }
}

// The check as printed: the count per verdict, each item, then the ear features side by side.
function lines(result: Check): Array<string> {
	const counts = VERDICTS.map(
		(verdict) =>
			`${verdict} ${String(result.items.filter((item) => item.verdict === verdict).length)}`,
	)

	return [
		`verdict: ${counts.join(', ')}`,
		...result.items.map((item) => `${item.name}: ${item.verdict} — ${item.detail}`),
		'ear features: clip | render',
		...result.features.map((feature) => `${feature.name}: ${feature.clip} | ${feature.render}`),
	]
}

const run_board_sound_ear_check = { check, lines }

export { run_board_sound_ear_check, type Check, type Item, type Verdict }
