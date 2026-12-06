import type { Band } from './run-board-sound-filter'
import { run_board_sound_voice, type Segment, type Sound } from './run-board-sound-voice'

// The flux theme's sounds not yet measured on a clip: new computed sounds of the kinds the scenes play
// (the moment each suits is named beside it, video id and second), never a copy of the film's own
// recording. The measured ones: `run-board-sound-flux-circuits.ts`, `-car.ts` and `-travel.ts`.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its numbers: hz, ms and peaks */

const { at_level, band_hiss, beep, rest } = run_board_sound_voice
const ROOT = 110
const CRACK_BAND: Band = { low_hz: 3000, high_hz: 10_000 }
const ROLL_BAND: Band = { low_hz: 40, high_hz: 400 }

// The stopwatches' alarm as Doc reads them (FWG3Dfss3Jc 189.6 s): from the scene, each beep's length
// and their spacing — two read clear, more under the talk after. Ours: the square wave and its pitch
// (110 Hz's fourth octave).
const STOPWATCH_BEEP_MS = 260
const STOPWATCH_EVERY_MS = 520
const STOPWATCH_PIP: Segment = beep(ROOT * 16, STOPWATCH_BEEP_MS, 'square', {
	decay_ms: STOPWATCH_BEEP_MS * 0.7,
})
const STOPWATCH: Sound = {
	peak: 0.12,
	layers: [[STOPWATCH_PIP, rest(STOPWATCH_EVERY_MS - STOPWATCH_BEEP_MS), STOPWATCH_PIP]],
}

// A lightning crack at `peak`: a bright crack and a short low roll (59p0f7HydLc 117 s, the strike).
function crack(peak: number): Sound {
	return {
		peak,
		layers: [
			[band_hiss(CRACK_BAND, 30, 10, 117)],
			[rest(10), at_level(0.7, band_hiss(ROLL_BAND, 700, 300, 118))],
		],
	}
}

const run_board_sound_flux_film = { STOPWATCH, crack }

export { run_board_sound_flux_film }
