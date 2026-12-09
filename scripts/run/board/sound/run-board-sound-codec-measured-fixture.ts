import type { Line, Measured } from './run-board-sound-codec-measured'
import type { BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'

// What the codec data tests check of a measured sound: its knots run forward from the start, its
// pitches above 0, its levels in [0, 1], its noise bands run low to high under the clips' top. Each
// problem a line of text, none for a sound in shape.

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

function problems_of(measured: Measured): Array<string> {
	const { lines, noise, upper } = measured
	const uppers = upper === undefined ? [] : noise_problems(upper, 'upper')
	const line_list = lines.flatMap((line, index) => line_problems(line, index))

	return [...line_list, ...noise_problems(noise, 'noise'), ...uppers]
}

const run_board_sound_codec_measured_fixture = { problems_of }

export { run_board_sound_codec_measured_fixture }
