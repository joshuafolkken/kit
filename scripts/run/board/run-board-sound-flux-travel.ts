import { run_board_sound_flux_ejle } from './run-board-sound-flux-ejle'
import { run_board_sound_flux_k7u } from './run-board-sound-flux-k7u'
import { run_board_sound_flux_track } from './run-board-sound-flux-track'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The time-travel sounds, each a stretch of one measured pass rebuilt layer by layer
// (`run-board-sound-flux-k7u.ts`, `run-board-sound-flux-ejle.ts`), cut where the board's moments
// fall and never stretched: the run-up's last stretch up to the jump, the jump through its tail.

const { JUMP_MS, K7U_LAYERS } = run_board_sound_flux_k7u
const { BOOM_MS, EJLE_LAYERS } = run_board_sound_flux_ejle
const { cut } = run_board_sound_flux_track
const { sound_samples } = run_board_sound_voice
// The passes whole, at the clips' own levels (full scale 1).
const K7U: Sound = { peak: 1, layers: K7U_LAYERS }
const EJLE: Sound = { peak: 1, layers: EJLE_LAYERS }
// Past the passes' ends: a cut to here runs to the end.
const END_MS = 60_000

// The NOTICE's run-up: the `ms` before the jump, the whine, the engine and the beeps where they fall.
function k7_build(ms: number): Samples {
	return cut(sound_samples(K7U), JUMP_MS - ms, JUMP_MS)
}

// The jump, its three bangs, the trails and the tail.
function k7_jump(peak: number): Sound {
	return { peak, layers: [[{ samples: () => cut(sound_samples(K7U), JUMP_MS, END_MS) }]] }
}

// The ENDING's rise: the `ms` of BTTF1's pass before its boom.
function rise(peak: number, ms: number): Sound {
	return { peak, layers: [[{ samples: () => cut(sound_samples(EJLE), BOOM_MS - ms, BOOM_MS) }]] }
}

// The boom, its three bangs and the trails after it.
function departure(peak: number): Sound {
	return { peak, layers: [[{ samples: () => cut(sound_samples(EJLE), BOOM_MS, END_MS) }]] }
}

const run_board_sound_flux_travel = { departure, k7_build, k7_jump, rise }

export { run_board_sound_flux_travel }
