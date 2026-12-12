import { run_board_sound_flux_k7u } from './run-board-sound-flux-k7u'
import { run_board_sound_flux_track } from './run-board-sound-flux-track'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// The time-travel sounds, each a stretch of the measured pass rebuilt layer by layer
// (`run-board-sound-flux-k7u.ts`), cut where the board's moments fall and never stretched: the
// run-up's last stretch up to the jump, the jump through its tail.

const { JUMP_MS, K7U_LAYERS } = run_board_sound_flux_k7u
const { cut } = run_board_sound_flux_track
const { sound_samples } = run_board_sound_voice
// The pass whole, at the clip's own level (full scale 1).
const K7U: Sound = { peak: 1, layers: K7U_LAYERS }
// Past the pass's end: a cut to here runs to the end.
const END_MS = 60_000
// The pass rendered once per process, on its first cut: both stretches are cut from the one pass.
const PASS: { samples?: Samples } = {}

function pass_samples(): Samples {
	PASS.samples ??= sound_samples(K7U)

	return PASS.samples
}

// The NOTICE's run-up: the `ms` before the jump, the whine, the engine and the beeps where they fall.
function k7_build(ms: number): Samples {
	return cut(pass_samples(), JUMP_MS - ms, JUMP_MS)
}

// The jump, its three bangs, the trails and the tail.
function k7_jump(peak: number): Sound {
	return { peak, layers: [[{ samples: () => cut(pass_samples(), JUMP_MS, END_MS) }]] }
}

const run_board_sound_flux_travel = { k7_build, k7_jump }

export { run_board_sound_flux_travel }
