import { run_board_sound_flux_car } from './run-board-sound-flux-car'
import { run_board_sound_flux_circuits } from './run-board-sound-flux-circuits'
import { run_board_sound_flux_circuits_on } from './run-board-sound-flux-circuits-on'
import { run_board_sound_flux_film } from './run-board-sound-flux-film'
import { run_board_sound_flux_track } from './run-board-sound-flux-track'
import { run_board_sound_flux_travel } from './run-board-sound-flux-travel'
import type { Cue, Palette } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import type { Bed, Sound } from './run-board-sound-voice'
import { run_board_theme_flux_context } from './run-board-theme-flux-context'
import { run_board_theme_flux_lines } from './run-board-theme-flux-lines'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'
import { run_board_theme_flux_parts } from './run-board-theme-flux-parts'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The flux board's palette: each event's sounds laid on the moments its picture draws, the times read
// from the theme's own time line so sound follows picture. The sounds: `run-board-sound-flux-*.ts`.
// Within an event, each sound's level is its clip's peak beside the event's loudest, as the clips have
// them. IDLE stays silent; typing is the keypad's.

/* eslint-disable @typescript-eslint/no-magic-numbers -- a palette is its levels */

const { crack } = run_board_sound_flux_film
const {
	beep_starts,
	confirm_samples,
	confirm_set,
	diode_beep,
	diode_beeps,
	switch_off,
	switch_on,
} = run_board_sound_flux_circuits
const { buun, switched_on } = run_board_sound_flux_circuits_on
const { door_close, drive, engine_on, re_entry } = run_board_sound_flux_car
const { k7_build, k7_jump, rise } = run_board_sound_flux_travel
const { ended } = run_board_sound_flux_track
const { TICK_MS } = run_board_theme_host_state
const { JUMP_TICKS, THAW_TICKS } = run_board_theme_flux_motion
const { DEPART_RUN, INTRO_AT, INTRO_TICKS } = run_board_theme_flux_parts
const { REPEAT_EVERY } = run_board_theme_flux_context
const { ROW_FLASHES } = run_board_theme_flux_lines

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const NOTICE_PEAK = 0.22
const ROW_PEAK = 0.11
const ROW_CRACK_PEAK = 0.06
// The switch-off rings on past the row's typing.
const ROW_RING_MS = 1140
const OPENING_PEAK = 0.2
// The buun's loudest against the switch-on's on the clip (scratch `parts-peak.ts`).
const BUUN_SHARE = 0.344
// The diode beep under the keypad line, at the ROW's level under its typing.
const OPENING_BEEP_PEAK = ROW_PEAK * 0.4
// The engine's level; the door, the drive and the rise sound with it, the sum staying under the
// NOTICE's.
const ENDING_PEAK = 0.17
// The engine's and the drive's fall to silence as the car leaves at the flash.
const GONE_FADE_MS = 60

// The confirm set's click is its loudest; the set sits as loud as it can under the ROW's.
const PROGRESS_PEAK = 0.1
// Under the typing, below the ROW's beep.
const PROGRESS_BEEP_PEAK = 0.035
const CONFIRM_MS = (confirm_samples().length * 1000) / run_board_sound_shape.SAMPLE_RATE

// A PROGRESS's beeps: the diode beep at its own rhythm from the start, each beat that ends within the
// typing.
function progress_beeps(letters: number): Array<Cue> {
	const beep = diode_beep(PROGRESS_BEEP_PEAK)

	return beep_starts(Math.max(1, letters) * TICK_MS).map((at_ms) => ({ at_ms, sound: beep }))
}

// A ROW's cracks: one on each flash of its triple flash, at the flash's level, the burst coming back
// every `REPEAT_EVERY` ticks while it types.
const ROW_CRACKS = ROW_FLASHES.map(({ start, level }) => ({
	start,
	sound: crack(ROW_CRACK_PEAK * level),
}))

function row_beats(letters: number): Array<Cue> {
	const bursts = Math.ceil(letters / REPEAT_EVERY)

	return Array.from({ length: bursts }, (_, burst) =>
		ROW_CRACKS.map(({ start, sound }) => ({
			at_ms: (burst * REPEAT_EVERY + start) * TICK_MS,
			sound,
		})),
	).flat()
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

// The ENDING's departure: the door shut, the engine on and the car driving off as the run-up starts,
// the rise into the flash, the re-entry on the flash's black screen.
function ending_cues(): Array<Cue> {
	const flash_ms = DEPART_RUN * TICK_MS
	const level = ENDING_PEAK / 0.503

	return [
		{ at_ms: 0, sound: door_close(level * 0.327) },
		// The car is gone at the flash: its engine and its drive end there, so the RE-ENTRY is heard alone.
		{ at_ms: 0, sound: ended(engine_on(ENDING_PEAK), flash_ms, GONE_FADE_MS) },
		// The drive's loudest before the flash is its clip's quieter start, so it is placed at that.
		{ at_ms: 0, sound: ended(drive(level * 0.076), flash_ms, GONE_FADE_MS) },
		// The pass's last stretch before its boom, as long as the run-up, uncut.
		{ at_ms: 0, sound: rise(level * 0.452, flash_ms) },
		// The ENDING's loudest from the flash on.
		{ at_ms: flash_ms, sound: re_entry(ENDING_PEAK) },
	]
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
		build: { peak: NOTICE_PEAK * (0.473 / 0.822), from_gain: 1, own: k7_build },
		peak: k7_jump(NOTICE_PEAK),
		// The video's sounds only: the pass's tail is the NOTICE's last sound.
		close: SILENT,
	},
	// A PROGRESS: the diode beep under its typing, the whole confirm set as its letters finish (the
	// beep was its end before; the main line's choice, the user may reverse).
	progress_cues: progress_beeps,
	progress_end: confirm_set(PROGRESS_PEAK),
	progress_ring_ms: CONFIRM_MS,
	row: {
		// The time circuits on as the row starts, the diode beeping at its own rhythm from the start while
		// it types, under the typing, off at its end. The switch-on and the first beep sound together; their
		// sum is the row's loudest.
		start: switch_on(ROW_PEAK * 0.65),
		during: { peak: ROW_PEAK * 0.4, from_gain: 1, own: diode_beeps },
		beats: row_beats,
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

const run_board_sound_palettes_flux = { FLUX, INTRO_FROM_MS, THAW_TICKS }

export { run_board_sound_palettes_flux }
