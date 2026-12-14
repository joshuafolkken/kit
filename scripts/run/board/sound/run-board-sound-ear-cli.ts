#!/usr/bin/env tsx
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { run_board_sound_ear_bands } from './run-board-sound-ear-bands'
import { run_board_sound_ear_check } from './run-board-sound-ear-check'
import { run_board_sound_ear_fft } from './run-board-sound-ear-fft'
import { run_board_sound_ear_frames } from './run-board-sound-ear-frames'
import { run_board_sound_ear_io } from './run-board-sound-ear-io'
import { run_board_sound_ear_lines, type TrackPoint } from './run-board-sound-ear-lines'
import { run_board_sound_ear_pitch } from './run-board-sound-ear-pitch'
import { run_board_sound_ear_shape } from './run-board-sound-ear-shape'
import type { Samples } from './run-board-sound-shape'

// `josh board:ear <analysis>` (joshuafolkken/kit#9627) — the ear-review yardsticks a codec cue is fit
// by, so a fit needs no scratch script ([fit](theme-sound-fit.md)): `clip` cuts a reference to a
// clip, `render` writes a cue as a sound slot plays it, `map` compares the two band by band, `check`
// cuts, renders and classes every item audible / borderline / inaudible (joshuafolkken/kit#9624), and
// `spectrum`, `track`, `pitch`, `frames`, `top` and `shape` read one WAV. `--from` / `--to` slice the WAV an
// analysis reads, in ms.

interface Values {
	from?: string
	to?: string
	range: string
	every: string
}

interface Analysis {
	// The positionals after the analysis's name.
	arity: number
	lines: (paths: ReadonlyArray<string>, values: Values) => Array<string> | undefined
}

interface Call {
	analysis: Analysis
	paths: Array<string>
	values: Values
}

const ARGV_OFFSET = 2
const DIGITS = 1
const SHARE_DIGITS = 3
const USAGE = [
	'Usage: josh board:ear clip <source> <out.wav> --from <ms> --to <ms>',
	'       josh board:ear render <cue> <slot> <out.wav>',
	'       josh board:ear map <clip.wav> <render.wav>',
	'       josh board:ear check <cue> <slot> <source> --from <ms> --to <ms>',
	'       josh board:ear spectrum|top <wav> [--range <dB>]',
	'       josh board:ear track|pitch <wav> [--every <ms>]',
	'       josh board:ear frames|shape <wav>',
	'  analyses of one WAV take --from <ms> --to <ms> to read a slice of it',
].join('\n')
const OPTIONS = {
	from: { type: 'string' },
	to: { type: 'string' },
	range: { type: 'string', default: '40' },
	every: { type: 'string', default: '50' },
} as const
const { samples_of } = run_board_sound_ear_fft

// `text` as a finite number; undefined when it is absent or is not one.
function number_of(text: string | undefined): number | undefined {
	const value = text === undefined || text === '' ? NaN : Number(text)

	return Number.isFinite(value) ? value : undefined
}

function fixed(value: number, digits = DIGITS): string {
	return value.toFixed(digits)
}

// The WAV at `wav`, sliced to `--from` / `--to` where given; throws when the slice holds no
// sample (past the WAV's end, or under one sample), which every analysis would misread as silence.
function read(wav: string, values: Values): Samples {
	const samples = run_board_sound_ear_io.clip(wav)
	const from = samples_of(number_of(values.from) ?? 0)
	const to = values.to === undefined ? samples.length : samples_of(number_of(values.to) ?? 0)
	const slice = samples.subarray(from, to)

	if (slice.length === 0) throw new Error(`${wav}: --from / --to select no sample of the WAV`)

	return slice
}

// A slice bound in ms: `fallback` when absent, undefined when it is not a number.
function bound_of(text: string | undefined, fallback: number): number | undefined {
	return text === undefined ? fallback : number_of(text)
}

// Whether `--from` / `--to`, where given, are numbers from 0 with `--to` past `--from`.
function slice_valid(values: Values): boolean {
	const from = bound_of(values.from, 0)
	const to = bound_of(values.to, Infinity)

	return from !== undefined && to !== undefined && from >= 0 && to > from
}

// `--from` and `--to` in ms; undefined unless both are numbers and `--to` is past `--from`.
function span_of(values: Values): [from: number, to: number] | undefined {
	const from = number_of(values.from) ?? Infinity
	const to = number_of(values.to) ?? -Infinity

	return to > from ? [from, to] : undefined
}

function clip_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const [source = '', out = ''] = paths
	const span = span_of(values)

	if (span === undefined) return undefined

	const [from, to] = span

	run_board_sound_ear_io.cut(source, out, from, to)

	return [`wrote ${out}: ${fixed(from, 0)}–${fixed(to, 0)} ms of ${source}`]
}

function render_lines(paths: ReadonlyArray<string>): Array<string> {
	const [cue = '', slot = '', out = ''] = paths

	run_board_sound_ear_io.write_wav(out, run_board_sound_ear_io.render(cue, slot))

	return [`wrote ${out}: ${cue} as SOUND ${slot}`]
}

// The cut of `source` over `span` as samples, through a temporary WAV removed afterwards.
function cut_samples(source: string, span: [from: number, to: number]): Samples {
	const directory = mkdtempSync(path.join(tmpdir(), 'board-ear-check-'))
	const out = path.join(directory, 'clip.wav')

	try {
		run_board_sound_ear_io.cut(source, out, ...span)

		return run_board_sound_ear_io.clip(out)
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

function check_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const [cue = '', slot = '', source = ''] = paths
	const span = span_of(values)

	if (span === undefined) return undefined

	const rendered = run_board_sound_ear_io.render(cue, slot)
	const result = run_board_sound_ear_check.check(cut_samples(source, span), rendered)

	return run_board_sound_ear_check.lines(result)
}

function map_lines(paths: ReadonlyArray<string>, values: Values): Array<string> {
	const [clip = '', render = ''] = paths
	const difference = run_board_sound_ear_bands.map_difference(
		read(clip, values),
		read(render, values),
	)
	const rows = run_board_sound_ear_bands.band_summaries(difference).map((summary) => {
		const { band, worst, audible_ms, borderline_ms } = summary
		const where = `${fixed(worst.difference_db)} dB at ${String(worst.at_ms)} ms`

		return `${String(band[0])}–${String(band[1])} Hz: worst ${where}, audible ${String(audible_ms)} ms, borderline ${String(borderline_ms)} ms`
	})

	return ['band: worst render − clip, time past 2× / 1× the 3 dB JND', ...rows]
}

function spectrum_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const range = number_of(values.range)

	if (range === undefined) return undefined

	const peaks = run_board_sound_ear_bands.long_peaks(read(paths[0] ?? '', values), range)

	return peaks.map((peak) => `${fixed(peak.hz)} Hz: ${fixed(peak.below_top_db)} dB`)
}

function top_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const range = number_of(values.range)

	if (range === undefined) return undefined

	const top = run_board_sound_ear_bands.top_band(read(paths[0] ?? '', values), range)
	const levels = top.levels_db.map(
		(level, khz) => `${String(khz)}–${String(khz + 1)} kHz: ${fixed(level)} dB`,
	)

	return [`top within ${fixed(range, 0)} dB: ${String(top.top_hz)} Hz`, ...levels]
}

// The track points `every` ms apart, each with its prominence over its band.
function point_lines(
	samples: Samples,
	points: ReadonlyArray<TrackPoint>,
	every: number,
): Array<string> {
	const step = Math.max(1, Math.round(every / run_board_sound_ear_lines.TRACK_STEP_MS))

	return points
		.filter((_, index) => index % step === 0)
		.map((point) => {
			const prominence = run_board_sound_ear_lines.prominence(samples, point.at_ms, point.hz)

			return `${String(point.at_ms)} ms: ${fixed(point.hz)} Hz, ${fixed(prominence)} dB over its band`
		})
}

function track_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const every = number_of(values.every)

	if (every === undefined || every <= 0) return undefined

	const samples = read(paths[0] ?? '', values)
	const points = run_board_sound_ear_lines.track(samples)
	const sweep = run_board_sound_ear_lines.sweep(points)

	if (sweep === undefined) return ['no held line']

	const summary = `${fixed(sweep.start_hz)} → ${fixed(sweep.end_hz)} Hz, largest step ${fixed(sweep.largest_step_cents)} cents, FM depth ${fixed(sweep.fm_depth_cents)} cents`

	return [summary, ...point_lines(samples, points, every)]
}

// The voice's pitch every `--every` ms: Hz and clarity, or `silent`.
function pitch_lines(paths: ReadonlyArray<string>, values: Values): Array<string> | undefined {
	const every = number_of(values.every)

	if (every === undefined || every <= 0) return undefined

	const points = run_board_sound_ear_pitch.pitch(read(paths[0] ?? '', values), every)

	return points.map((point) => {
		const reading = point.hz > 0 ? `${fixed(point.hz)} Hz` : 'silent'

		return `${String(point.at_ms)} ms: ${reading}, clarity ${fixed(point.clarity, SHARE_DIGITS - 1)}`
	})
}

function frames_lines(paths: ReadonlyArray<string>, values: Values): Array<string> {
	const frames = run_board_sound_ear_frames.frames(read(paths[0] ?? '', values))
	const bands = frames.kurtosis.map(
		(entry) =>
			`kurtosis ${String(entry.band[0])}–${String(entry.band[1])} Hz: ${fixed(entry.kurtosis)}`,
	)

	return [
		`AM depth: ${fixed(frames.am_depth, SHARE_DIGITS)}`,
		`pulse: ${fixed(frames.pulse.period_ms, SHARE_DIGITS - 1)} ms, strength ${fixed(frames.pulse.strength, SHARE_DIGITS)}`,
		...bands,
		`crackles: ${fixed(frames.crackle_per_second)} per second`,
	]
}

function shape_lines(paths: ReadonlyArray<string>, values: Values): Array<string> {
	const shape = run_board_sound_ear_shape.shape(read(paths[0] ?? '', values))
	const points = shape.tail.map(
		(entry) => `tail +${String(entry.after_ms)} ms: ${fixed(entry.level_db)} dB`,
	)
	const tail = points.length > 0 ? points : ['tail: the WAV ends before +50 ms']

	return [
		`attack: starts ${String(shape.attack.start_ms)} ms, rises in ${String(shape.attack.rise_ms)} ms`,
		`length: ${String(shape.length_ms)} ms`,
		...tail,
		`tonal share: ${fixed(shape.tonal_share, SHARE_DIGITS)}`,
	]
}

const ANALYSES: ReadonlyMap<string, Analysis> = new Map([
	['clip', { arity: 2, lines: clip_lines }],
	['render', { arity: 3, lines: render_lines }],
	['map', { arity: 2, lines: map_lines }],
	['check', { arity: 3, lines: check_lines }],
	['spectrum', { arity: 1, lines: spectrum_lines }],
	['track', { arity: 1, lines: track_lines }],
	['pitch', { arity: 1, lines: pitch_lines }],
	['frames', { arity: 1, lines: frames_lines }],
	['top', { arity: 1, lines: top_lines }],
	['shape', { arity: 1, lines: shape_lines }],
])

// The analysis named first in `positionals` with its paths; undefined for an unknown analysis, a bad
// slice or the wrong count of paths.
function call_of(positionals: ReadonlyArray<string>, values: Values): Call | undefined {
	const [name = '', ...paths] = positionals
	const analysis = ANALYSES.get(name)
	const is_whole = analysis?.arity === paths.length && slice_valid(values)

	return is_whole ? { analysis, paths, values } : undefined
}

// The report for `argv`, or undefined for a call `call_of` refuses; throws `parseArgs`'s error for an
// unknown flag or a flag with no value, and when a WAV cannot be read.
function report(argv: ReadonlyArray<string>): Array<string> | undefined {
	const { values, positionals } = parseArgs({
		args: [...argv],
		options: OPTIONS,
		allowPositionals: true,
	})
	const call = call_of(positionals, values)

	return call?.analysis.lines(call.paths, call.values)
}

function run(argv: ReadonlyArray<string>): number {
	return run_board_sound_ear_io.printed(() => report(argv), USAGE)
}

function main(argv: ReadonlyArray<string>): void {
	process.exitCode = run(argv)
}

const run_board_sound_ear_cli = { run }

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(ARGV_OFFSET))

export { run_board_sound_ear_cli }
