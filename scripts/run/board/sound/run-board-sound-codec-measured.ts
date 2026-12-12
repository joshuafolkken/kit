import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// A codec sound as measured on its clip (its lines kept in `run-board-sound-codec-menu.ts`, `-dial.ts`, `-close.ts`):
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

// A measured sound: its lines and the noise left under them, at the clip's balance; where `upper` is
// given, the noise's upper bands apart from `noise`, on an envelope of their own, for a clip whose
// higher bands fade at their own pace.
interface Measured {
	lines: ReadonlyArray<Line>
	noise: BodyPart
	upper?: BodyPart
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

// `part`'s noise, its band edges at its own `order` where it gives one, else at `NOISE_ORDER`, so nothing
// spills past its top band as the clips have nothing there (none over 16 kHz).
function noise_of(part: BodyPart): Array<Segment> {
	return [body_of({ ...part, order: part.order ?? NOISE_ORDER })]
}

// `measured` as a sound, its loudest sample at `peak`: its lines, its noise and its upper noise where
// given.
function sound_of(measured: Measured, peak: number): Sound {
	const { lines, noise, upper } = measured
	const uppers = upper === undefined ? [] : [noise_of(upper)]

	return {
		peak,
		layers: [...lines.map((line) => line_of(line)), noise_of(noise), ...uppers],
	}
}

const run_board_sound_codec_measured = { noise_of, sound_of }

export { run_board_sound_codec_measured }
export type { Line, Measured }
