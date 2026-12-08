import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// A codec sound as measured on its clip (`run-board-sound-codec-calls.ts`, `-menu.ts`, `-items.ts`):
// sine lines, each read knot by knot from the clip's spectrum, over the noise the lines leave. The
// noise's band levels and overall level (read again in scratch with the bands' steep edges, 2026-12-09)
// are the clip less the background
// around the sound (bin by bin, the lower of before and after it, the music not counted as noise)
// and less the lines, read below 16 kHz (the clip's upper limit), with the bins near a line's pitch
// left to the line, and the bands fitted together so each band's spill into the next is counted.
// Computed, never recorded.

// One sine line: from `at` ms into the sound, its pitch and its level knots, each from the line's start,
// the level at the clip's own amplitude (full scale 1).
interface Line {
	at: number
	pitch: ReadonlyArray<Knot>
	level: ReadonlyArray<Knot>
}

// A measured sound: its lines and the noise left under them, at the clip's balance.
interface Measured {
	lines: ReadonlyArray<Line>
	noise: BodyPart
}

const { body_of, tones_of } = run_board_sound_flux_body
const { rest } = run_board_sound_voice
// The noise's band edges' Butterworth order (`run-board-sound-filter.ts` → `Band.order`): read in
// scratch (2026-12-09), 10-16 kHz over the clip at 2 / 4 / 6 / 8 — order 6 the lowest past which a
// steeper edge gains under 2 dB, the rest being each band's flat top rather than its skirt.
const NOISE_ORDER = 6

function line_of(line: Line): Array<Segment> {
	return [rest(line.at), tones_of(line.pitch, [{ ratio: 1, levels: line.level }])]
}

// `measured` as a sound, its loudest sample at `peak`; its noise's band edges at `NOISE_ORDER`, so
// nothing spills past its top band as the clips have nothing there (none over 16 kHz).
function sound_of(measured: Measured, peak: number): Sound {
	const noise = { ...measured.noise, order: NOISE_ORDER }

	return {
		peak,
		layers: [...measured.lines.map((line) => line_of(line)), [body_of(noise)]],
	}
}

// Where `measured` ends: its noise's last knot or its last line's, whichever is later.
function end_of(measured: Measured): number {
	const line_ends = measured.lines.map((line) => line.at + (line.level.at(-1)?.[0] ?? 0))

	return Math.max(measured.noise.knots.at(-1)?.[0] ?? 0, ...line_ends)
}

// `line` up to its own last silence at or before `to` (ms into the sound), so it ends on a level of 0
// rather than mid-wave; none where it has no silence there after its start.
function line_to(line: Line, to: number): Line | undefined {
	const silences = line.level.filter(([at, level]) => level === 0 && at > 0 && line.at + at <= to)
	const last = silences.at(-1)?.[0]

	if (last === undefined) return undefined

	return {
		at: line.at,
		pitch: line.pitch.filter(([at]) => at <= last),
		level: line.level.filter(([at]) => at <= last),
	}
}

// `measured` held `ms` long in place of its whole hold, for a sound whose release is its noise alone:
// its lines to their last silence before the release, its noise to the release, then the noise's own
// last `release_ms` — the hold let go sooner, never cut mid-wave or stretched.
function held_for(measured: Measured, ms: number, release_ms: number): Measured {
	const end = end_of(measured)
	const release_at = ms - release_ms
	const { knots } = measured.noise
	const held = knots.filter(([at]) => at < release_at)
	const release = knots.filter(([at]) => at >= end - release_ms)
	const sooner = release.map(([at, level]): Knot => [at - end + ms, level])
	const lines = measured.lines.map((line) => line_to(line, release_at))

	return {
		lines: lines.filter((line) => line !== undefined),
		noise: { ...measured.noise, knots: [...held, ...sooner] },
	}
}

// The pitch `line` holds `at` ms into it: its last knot by then, else its first.
function pitch_at(line: Line, at: number): number {
	const knot = line.pitch.findLast(([knot_at]) => knot_at <= at) ?? line.pitch[0]

	return knot?.[1] ?? 0
}

// `knots` from `from` to `to` ms, counted from `from`.
function knots_within(knots: ReadonlyArray<Knot>, from: number, to: number): Array<Knot> {
	return knots.filter(([at]) => at >= from && at <= to).map(([at, value]) => [at - from, value])
}

// `line` from one of its silences, `from` ms into it, to the next, `to`, as a line of its own.
function piece_of(line: Line, from: number, to: number): Line {
	const pitch = knots_within(line.pitch, from, to).filter(([at]) => at > 0)

	return {
		at: line.at + from,
		pitch: [[0, pitch_at(line, from)], ...pitch],
		level: knots_within(line.level, from, to),
	}
}

// `line` cut at its silences into the sounding stretches between them.
function pieces_of(line: Line): Array<Line> {
	const silences = line.level.filter(([, level]) => level === 0).map(([at]) => at)
	const pieces = silences.slice(1).map((to, index) => piece_of(line, silences[index] ?? 0, to))

	return pieces.filter((piece) => piece.level.some(([, level]) => level > 0))
}

// `measured` with its stretch from `from` to `to` ms into it played twice, the rest moved on after
// it: its lines cut at their silences, those ending by `to` played first, then those from `from` on
// again; its noise to `to`, then from `from` on again. Longer by the repeat, never stretched.
function repeated(measured: Measured, from: number, to: number): Measured {
	const shift = to - from
	const pieces = measured.lines.flatMap((line) => pieces_of(line))
	const { knots } = measured.noise
	const first = pieces.filter((piece) => piece.at + (piece.level.at(-1)?.[0] ?? 0) <= to)
	const again = pieces.filter((piece) => piece.at >= from)
	const moved = knots.filter(([at]) => at >= from).map(([at, level]): Knot => [at + shift, level])

	return {
		lines: [...first, ...again.map((piece) => ({ ...piece, at: piece.at + shift }))],
		noise: { ...measured.noise, knots: [...knots.filter(([at]) => at < to), ...moved] },
	}
}

const run_board_sound_codec_measured = { held_for, repeated, sound_of }

export { run_board_sound_codec_measured }
export type { Line, Measured }
