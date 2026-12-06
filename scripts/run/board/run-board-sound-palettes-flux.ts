import { run_board_sound_flux_car } from './run-board-sound-flux-car'
import { run_board_sound_flux_circuits } from './run-board-sound-flux-circuits'
import { run_board_sound_flux_film } from './run-board-sound-flux-film'
import { run_board_sound_flux_travel } from './run-board-sound-flux-travel'
import type { Cue, Palette } from './run-board-sound-score'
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

const { STOPWATCH, crack } = run_board_sound_flux_film
const { BEEP_AFTER_SWITCH_MS, BEEP_EVERY_MS, diode_beep, switch_off, switch_on } =
	run_board_sound_flux_circuits
const { capacitor, door_close, door_open, drive, engine_off, engine_on, frozen, re_entry } =
	run_board_sound_flux_car
const { RISE_MS, departure, k7_build, k7_jump, rise } = run_board_sound_flux_travel
const { TICK_MS, PEAK_TICKS, TRACE_END } = run_board_theme_host_state
const { THAW_TICKS, WASH_TICKS } = run_board_theme_flux_motion
const { ARRIVE_AT, ARRIVE_FLASHES, ARRIVE_THAW, DEPART_RUN, THAW_AT } = run_board_theme_flux_parts
const { REPEAT_EVERY } = run_board_theme_flux_context
const { ROW_FLASHES } = run_board_theme_flux_lines

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const PEAK_MS = PEAK_TICKS * TICK_MS
// The host closes a NOTICE as its trace ends; the vents hiss on to it.
const CLOSE_AT_MS = (PEAK_TICKS + TRACE_END) * TICK_MS
const THAW_FROM_MS = PEAK_MS + WASH_TICKS * TICK_MS
const NOTICE_PEAK = 0.22
const ROW_PEAK = 0.11
const ROW_CRACK_PEAK = 0.06
// The switch-off rings on past the row's typing.
const ROW_RING_MS = 1140
const OPENING_PEAK = 0.2
// The engine's level; the door, the drive and the rise sound with it, the sum staying under the
// NOTICE's.
const ENDING_PEAK = 0.17

// The NOTICE's thaw: the frozen car's vents from the wash's end to the close.
function notice_cues(): Array<Cue> {
	return [
		{
			at_ms: THAW_FROM_MS,
			sound: frozen(CLOSE_AT_MS - THAW_FROM_MS, NOTICE_PEAK * 0.26),
		},
	]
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

// The OPENING's diode beeps: from the switch-on, one each beat until the car arrives, at the beep's
// level beside the switch-on in the clip.
function opening_beeps(switch_peak: number): Array<Cue> {
	const until_ms = ARRIVE_AT * TICK_MS
	const count = Math.max(0, Math.ceil((until_ms - BEEP_AFTER_SWITCH_MS) / BEEP_EVERY_MS))
	const sound = diode_beep(switch_peak * 0.09)

	return Array.from({ length: count }, (_, index) => ({
		at_ms: BEEP_AFTER_SWITCH_MS + index * BEEP_EVERY_MS,
		sound,
	}))
}

// The OPENING's arrival: the time circuits on and beeping while the keypad line types, the re-entry
// on the first flash, the vents through the thaw, the engine off as it ends and the door opening.
function opening_cues(): Array<Cue> {
	const switch_peak = OPENING_PEAK * 0.7
	const arrive_ms = (ARRIVE_AT + (ARRIVE_FLASHES[0]?.start ?? 0)) * TICK_MS
	const thaw_ms = (ARRIVE_AT + THAW_AT) * TICK_MS
	const parked_ms = thaw_ms + ARRIVE_THAW * TICK_MS

	return [
		{ at_ms: 0, sound: switch_on(switch_peak) },
		...opening_beeps(switch_peak),
		{ at_ms: arrive_ms, sound: re_entry(OPENING_PEAK) },
		{ at_ms: thaw_ms, sound: frozen(ARRIVE_THAW * TICK_MS, OPENING_PEAK * 0.127) },
		{ at_ms: parked_ms, sound: engine_off(OPENING_PEAK * 0.586) },
		{ at_ms: parked_ms + 1750, sound: door_open(OPENING_PEAK * 0.886) },
	]
}

// The ENDING's departure: the door shut, the engine on and the car driving off as the run-up starts,
// the rise into the boom on the flash, the trails burning out on the empty screen.
function ending_cues(): Array<Cue> {
	const flash_ms = DEPART_RUN * TICK_MS
	const level = ENDING_PEAK / 0.503

	return [
		{ at_ms: 0, sound: door_close(level * 0.327) },
		{ at_ms: 0, sound: engine_on(ENDING_PEAK) },
		{ at_ms: 0, sound: drive(level * 0.235) },
		{ at_ms: Math.max(0, flash_ms - RISE_MS), sound: rise(level * 0.195) },
		{ at_ms: flash_ms, sound: departure(level * 0.49) },
	]
}

const FLUX: Palette = {
	name: 'flux',
	notice: {
		// The time circuits switching on as the NOTICE starts, as Doc's do before he keys in a date.
		call: switch_on(0.16),
		// Nothing held under it: the run-up builds to the peak, the jump's own trails follow it.
		bed: QUIET,
		build: { peak: NOTICE_PEAK * (0.475 / 0.819), from_gain: 1, own: () => k7_build() },
		peak: k7_jump(NOTICE_PEAK),
		// The stopwatches' alarm as the NOTICE closes: the trip timed out.
		close: STOPWATCH,
		cues: notice_cues(),
	},
	// The diode beep as a PROGRESS is typed through.
	progress_end: diode_beep(0.09),
	row: {
		// The time circuits on as the row starts, the capacitor fluxing while it types, off at its end.
		start: switch_on(ROW_PEAK),
		during: { peak: ROW_PEAK * 0.55, from_gain: 1, own: capacitor },
		beats: row_beats,
		end: switch_off(ROW_PEAK),
		ring_ms: ROW_RING_MS,
	},
	appear: SILENT,
	vanish: SILENT,
	opening_cues: opening_cues(),
	ending_cues: ending_cues(),
	part_bed: QUIET,
}

const run_board_sound_palettes_flux = { FLUX, THAW_TICKS }

export { run_board_sound_palettes_flux }
