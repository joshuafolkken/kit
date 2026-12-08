import { run_board_sound_flux_body, type BodyPart } from './run-board-sound-flux-body'
import type { Knot } from './run-board-sound-trace'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// A codec sound as measured on its clip (`run-board-sound-codec-calls.ts`, `-menu.ts`, `-items.ts`):
// sine lines, each read knot by knot from the clip's spectrum, over the noise the lines leave. Computed,
// never recorded.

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

function line_of(line: Line): Array<Segment> {
	return [rest(line.at), tones_of(line.pitch, [{ ratio: 1, levels: line.level }])]
}

// `measured` as a sound, its loudest sample at `peak`.
function sound_of(measured: Measured, peak: number): Sound {
	return {
		peak,
		layers: [...measured.lines.map((line) => line_of(line)), [body_of(measured.noise)]],
	}
}

const run_board_sound_codec_measured = { sound_of }

export { run_board_sound_codec_measured }
export type { Line, Measured }
