import type { Line, Measured } from './run-board-sound-codec-measured'
import type { Harmonic, Source, Voice } from './run-board-sound-codec-source'
import type { BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

// What the codec data tests check of a measured sound: its knots run forward from the start, its
// pitches above 0, its levels in [0, 1], its noise bands run low to high under the clips' top. Each
// problem a line of text, none for a sound in shape. A source model (`run-board-sound-codec-source.ts`)
// alike: each voice's pitch above 0, its envelope and each harmonic's ratio in [0, 1], the envelope
// and every noise's knots ending at 0.

const TOP_HZ = 16_000

function is_after(knots: ReadonlyArray<Knot>, index: number): boolean {
	const before = knots[index - 1]

	return before === undefined || (knots[index]?.[0] ?? 0) >= before[0]
}

function is_forward(knots: ReadonlyArray<Knot>): boolean {
	return knots.every(([at], index) => at >= 0 && is_after(knots, index))
}

function is_within(knots: ReadonlyArray<Knot>, low: number, high: number): boolean {
	return knots.length > 0 && knots.every(([, value]) => value >= low && value <= high)
}

function is_knotted(knots: ReadonlyArray<Knot>, low: number, high: number): boolean {
	return is_forward(knots) && is_within(knots, low, high)
}

function is_band(low: number, high: number): boolean {
	return low >= 0 && low < high && high <= TOP_HZ
}

function is_banded(part: BodyPart): boolean {
	const { spectrum } = part

	return spectrum.length > 0 && spectrum.every(([low, high]) => is_band(low, high))
}

// Each check's name and whether it holds.
function failed(checks: ReadonlyArray<readonly [string, boolean]>): Array<string> {
	return checks.filter(([, is_held]) => !is_held).map(([name]) => name)
}

function line_problems(line: Line, index: number): Array<string> {
	const name = `line ${String(index)}`

	return failed([
		[`${name} start`, line.at >= 0],
		[`${name} pitch`, is_knotted(line.pitch, 1, Infinity)],
		[`${name} level`, is_knotted(line.level, 0, 1)],
	])
}

function noise_problems(part: BodyPart, name: string): Array<string> {
	return failed([
		[`${name} bands`, is_banded(part)],
		[`${name} knots`, is_knotted(part.knots, 0, 1)],
		[`${name} peak`, part.peak > 0 && part.peak <= 1],
	])
}

// Each of `lines`' problems: a line's start, pitch and level.
function lines_problems_of(lines: ReadonlyArray<Line>): Array<string> {
	return lines.flatMap((line, index) => line_problems(line, index))
}

// Whether `knots` run forward from the start, each level in [0, 1].
function is_level(knots: ReadonlyArray<Knot>): boolean {
	return is_knotted(knots, 0, 1)
}

function problems_of(measured: Measured): Array<string> {
	const { lines, noise, upper } = measured
	const uppers = upper === undefined ? [] : noise_problems(upper, 'upper')

	return [...lines_problems_of(lines), ...noise_problems(noise, 'noise'), ...uppers]
}

function is_ended(knots: ReadonlyArray<Knot>): boolean {
	return knots.at(-1)?.[1] === 0
}

function harmonic_problems(harmonic: Harmonic, name: string): Array<string> {
	return failed([
		[`${name} multiple`, harmonic.multiple > 0],
		[`${name} ratio`, is_knotted(harmonic.ratio, 0, 1)],
	])
}

function voice_problems(voice: Voice, index: number): Array<string> {
	const name = `voice ${String(index)}`
	const harmonics = voice.harmonics.flatMap((harmonic) =>
		harmonic_problems(harmonic, `${name} x${String(harmonic.multiple)}`),
	)

	return [
		...failed([
			[`${name} start`, voice.at >= 0],
			[`${name} pitch`, is_knotted(voice.pitch, 1, Infinity)],
			[`${name} envelope`, is_knotted(voice.envelope, 0, 1) && is_ended(voice.envelope)],
		]),
		...harmonics,
	]
}

function source_noise_problems(part: BodyPart, index: number): Array<string> {
	const name = `noise ${String(index)}`

	return [...noise_problems(part, name), ...failed([[`${name} end`, is_ended(part.knots)]])]
}

function source_problems_of(source: Source): Array<string> {
	return [
		...source.voices.flatMap((voice, index) => voice_problems(voice, index)),
		...source.noises.flatMap((part, index) => source_noise_problems(part, index)),
	]
}

const run_board_sound_codec_measured_fixture = {
	is_level,
	lines_problems_of,
	problems_of,
	source_problems_of,
}

export { run_board_sound_codec_measured_fixture }
