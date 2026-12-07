import { run_board_theme_flux_motion } from '#scripts/run/board/theme/flux/run-board-theme-flux-motion'
import { run_board_theme_flux_parts } from '#scripts/run/board/theme/flux/run-board-theme-flux-parts'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_sound_flux_circuits } from './run-board-sound-flux-circuits'
import { run_board_sound_flux_circuits_on } from './run-board-sound-flux-circuits-on'
import { run_board_sound_flux_crackle } from './run-board-sound-flux-crackle'
import { run_board_sound_flux_re_entry } from './run-board-sound-flux-re-entry'
import { run_board_sound_flux_travel } from './run-board-sound-flux-travel'
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import type { Bed, Sound } from './run-board-sound-voice'

// The flux board's palette: each event's sounds laid on the moments its picture draws, the times read
// from the theme's own time line so sound follows picture. The sounds: `run-board-sound-flux-*.ts`.
// Within an event, each sound's level is its clip's peak beside the event's loudest, as the clips have
// them. IDLE stays silent; typing is the keypad's.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its levels */

const {
	BEEP_MS,
	beep_starts,
	confirm_samples,
	confirm_set,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
} = run_board_sound_flux_circuits
const { buun, switched_on } = run_board_sound_flux_circuits_on
const { crackle_cues } = run_board_sound_flux_crackle
const { re_entry } = run_board_sound_flux_re_entry
const { k7_build, k7_jump } = run_board_sound_flux_travel
const { TICK_MS } = run_board_theme_host_state
const { JUMP_TICKS } = run_board_theme_flux_motion
const { INTRO_AT, INTRO_TICKS, RE_ENTRY_AT_MS } = run_board_theme_flux_parts

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const NOTICE_PEAK = 0.22
// The run-up's loudest against the jump's as the rebuilt pass has them (`run-board-sound-flux-k7u.ts`,
// both at the clip's own level), so the roar before the jump keeps its level against the jump's first
// thump (k7uPmoGPdog 12.46 s); the clip's own peaks put it 4.4 dB lower, the thump that much too loud.
const BUILD_SHARE = 0.95
const ROW_PEAK = 0.11
// The switch-off rings on past the row's typing.
const ROW_RING_MS = 1140
const OPENING_PEAK = 0.2
// The buun's loudest against the switch-on's on the clip (scratch `parts-peak.ts`).
const BUUN_SHARE = 0.344
// The diode beep under the keypad line, at the ROW's level under its typing.
const OPENING_BEEP_PEAK = ROW_PEAK * 0.4
// The RE-ENTRY's level, under the NOTICE's.
const ENDING_PEAK = 0.17

// The confirm set's click is its loudest; the set sits as loud as it can under the ROW's.
const PROGRESS_PEAK = 0.1
// Under the typing, below the ROW's beep.
const PROGRESS_BEEP_PEAK = 0.035
const CONFIRM_MS = (confirm_samples().length * 1000) / run_board_sound_shape.SAMPLE_RATE

// The interior's spark sound under a ROW's diode beep (`run-board-sound-flux-crackle.ts`): its
// loudest sample. Measured, the film has its band RMS 4.3 dB over the beep's (FWG3Dfss3Jc
// 233.3-234.6 / 237.0-237.9 s). The level is by ear: at the ROW's own (0.11) the user found it too
// loud (2026-12-07), and 0.04 on the crackle before this one was right; the spark sound's peak stands
// nearer its RMS, so this keeps that RMS (rows of 30 to 120 letters): its band RMS about 16.4 dB under the
// beep's.
const ROW_CRACKLE_PEAK = 0.031

// A ROW's crackle, under its beep for as long as the beep plays.
function row_crackle(letters: number): Array<Cue> {
	return crackle_cues(ROW_CRACKLE_PEAK, Math.max(1, letters) * TICK_MS, BEEP_MS)
}

// A PROGRESS's beeps: the diode beep at its own rhythm from the start, each beat that ends within the
// typing.
function progress_beeps(letters: number): Array<Cue> {
	const beep = diode_beep(PROGRESS_BEEP_PEAK)

	return beep_starts(Math.max(1, letters) * TICK_MS).map((at_ms) => ({ at_ms, sound: beep }))
}

// The OPENING in the user's order, no sound over another: the switch-on and its kyu-kyu from the
// start, the diode beep under the keypad line while it types, as under a ROW's; the buun the board
// comes up on is its last sound (`appear`). The arrival has no other sound.
function opening_cues(): Array<Cue> {
	const typing_ms = INTRO_TICKS * TICK_MS
	const beep = diode_beep(OPENING_BEEP_PEAK)

	return [
		{ at_ms: 0, sound: switched_on(OPENING_PEAK) },
		...beep_starts(typing_ms).map((at_ms) => ({ at_ms: INTRO_AT * TICK_MS + at_ms, sound: beep })),
	]
}

// The ENDING: the RE-ENTRY whole, its crack on the flash, the picture timed to it
// (`run-board-theme-flux-parts.ts`).
function ending_cues(): Array<Cue> {
	return [{ at_ms: RE_ENTRY_AT_MS, sound: re_entry(ENDING_PEAK) }]
}

const FLUX: Palette = {
	name: 'flux',
	// The first pass whole, the video's sounds only: its run-up from the whine's first sound to the jump,
	// the jump on the picture's peak, the trails and the tail. No call, no vents, no close.
	notice: {
		peak_ticks: JUMP_TICKS,
		call: SILENT,
		// Nothing held under it: the run-up builds to the peak, the jump's own trails follow it.
		bed: QUIET,
		build: { peak: NOTICE_PEAK * BUILD_SHARE, from_gain: 1, own: k7_build },
		peak: k7_jump(NOTICE_PEAK),
		// The video's sounds only: the pass's tail is the NOTICE's last sound.
		close: SILENT,
	},
	// A PROGRESS: the diode beep under its typing, the whole confirm set as its letters finish.
	progress_cues: progress_beeps,
	progress_end: confirm_set(PROGRESS_PEAK),
	progress_ring_ms: CONFIRM_MS,
	row: {
		// The time circuits on as the row starts, the diode beeping at its own rhythm once the switch-on
		// has ended while it types, under the typing, off at its end; the switch-on is the row's loudest.
		// The flashes are silent (the user's choice, 2026-12-07).
		start: switch_on(ROW_PEAK),
		during: { peak: ROW_PEAK * 0.4, from_gain: 1, own: diode_beeps },
		// The interior's crackle under the beep, as long as it plays.
		beats: row_crackle,
		end: switch_off(ROW_PEAK),
		ring_ms: ROW_RING_MS,
	},
	// The gauges' buun, ending as the OPENING ends (the score lays the last sound so), the arrival as
	// long as it; at its balance against the switch-on on the clip.
	appear: buun(OPENING_PEAK * BUUN_SHARE),
	vanish: SILENT,
	opening_cues: opening_cues(),
	ending_cues: ending_cues(),
	part_bed: QUIET,
}

// When the OPENING's keypad line starts typing: its trill sounds from there.
const INTRO_FROM_MS = INTRO_AT * TICK_MS

const run_board_sound_palettes_flux = { FLUX, INTRO_FROM_MS }

export { run_board_sound_palettes_flux }
