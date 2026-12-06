import { run_board_sound_flux_film } from './run-board-sound-flux-film'
import type { Cue, Palette } from './run-board-sound-score'
import type { Bed, Sound } from './run-board-sound-voice'
import { run_board_theme_flux_context } from './run-board-theme-flux-context'
import { run_board_theme_flux_jump } from './run-board-theme-flux-jump'
import { run_board_theme_flux_lines } from './run-board-theme-flux-lines'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'
import { run_board_theme_flux_parts } from './run-board-theme-flux-parts'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The flux board's palette: each event's sounds laid on the moments its picture draws, the times read
// from the theme's own time line so sound follows picture. The sounds: `run-board-sound-flux-film.ts`.
// IDLE stays silent; typing and its typed end are the keypad's.

const { CLUNK, JUMP, KEY, SCAN, STOPWATCH, SWITCH_ON, bang, charge, crack, roar, vent } =
	run_board_sound_flux_film
const { TICK_MS, PEAK_TICKS, TRACE_END } = run_board_theme_host_state
const { LEAD_TICKS, THAW_TICKS, WASH_TICKS } = run_board_theme_flux_motion
const { FIRE_TICKS } = run_board_theme_flux_jump
const { ARRIVE_AT, ARRIVE_FLASHES, ARRIVE_THAW, DEPART_RUN, THAW_AT } = run_board_theme_flux_parts
const { REPEAT_EVERY } = run_board_theme_flux_context
const { ROW_FLASHES } = run_board_theme_flux_lines

const SILENT: Sound = { peak: 0, layers: [] }
const QUIET: Bed = { peak: 0, from_gain: 1 }
const PEAK_MS = PEAK_TICKS * TICK_MS
const LEAD_MS = LEAD_TICKS * TICK_MS
const FIRE_MS = FIRE_TICKS * TICK_MS
// The host closes a NOTICE as its trace ends; the vents hiss on to it.
const CLOSE_AT_MS = (PEAK_TICKS + TRACE_END) * TICK_MS
const THAW_FROM_MS = PEAK_MS + WASH_TICKS * TICK_MS
// The run-up's level beside the jump, the flames' and the vents'.
const CHARGE_PEAK = 0.11
const VENT_PEAK = 0.07
// The loudest bang of the arrival and the loudest crack of a ROW.
const ARRIVAL_PEAK = 0.2
const ROW_PEAK = 0.06
const ROW_RING_MS = 150

// The run-up as a one-shot `ms` long (the ENDING's departure).
function run_up(ms: number): Sound {
	return { peak: CHARGE_PEAK, layers: [[{ samples: () => charge(ms, LEAD_MS) }]] }
}

// The NOTICE's JUMP after its peak: the flames burning as the trails run, the vents hissing from the
// wash's end through the thaw to the close.
function notice_cues(): Array<Cue> {
	return [
		{ at_ms: PEAK_MS, sound: roar(FIRE_MS) },
		{ at_ms: THAW_FROM_MS, sound: vent(CLOSE_AT_MS - THAW_FROM_MS, VENT_PEAK) },
	]
}

// A ROW's cracks: one on each flash of its triple flash, at the flash's level, the burst coming back
// every `REPEAT_EVERY` ticks while it types.
const ROW_CRACKS = ROW_FLASHES.map(({ start, level }) => ({
	start,
	sound: crack(ROW_PEAK * level),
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

// The OPENING's arrival: a bang on each of its three flashes at the flash's level, then the vents
// hissing through the thaw.
function opening_cues(): Array<Cue> {
	const bangs = ARRIVE_FLASHES.map(({ start, level }) => ({
		at_ms: (ARRIVE_AT + start) * TICK_MS,
		sound: bang(ARRIVAL_PEAK * level),
	}))
	const thaw = {
		at_ms: (ARRIVE_AT + THAW_AT) * TICK_MS,
		sound: vent(ARRIVE_THAW * TICK_MS, VENT_PEAK),
	}

	// The time circuits switch on before the keypad line types, in the scene's order.
	return [{ at_ms: 0, sound: SWITCH_ON }, ...bangs, thaw]
}

// The ENDING's departure: the run-up, the jump on its flash, the flames burning out on the empty screen.
function ending_cues(): Array<Cue> {
	const flash_ms = DEPART_RUN * TICK_MS

	return [
		{ at_ms: 0, sound: run_up(flash_ms) },
		{ at_ms: flash_ms, sound: JUMP },
		{ at_ms: flash_ms, sound: roar(FIRE_MS) },
	]
}

const FLUX: Palette = {
	name: 'flux',
	notice: {
		// The time circuits switching on as the NOTICE starts, as Doc's do before he keys in a date.
		call: SWITCH_ON,
		// Nothing held under it: the run-up builds to the peak, the jump's own sounds follow it.
		bed: QUIET,
		build: { peak: CHARGE_PEAK, from_gain: 1, own: (ms) => charge(ms, LEAD_MS) },
		peak: JUMP,
		// The stopwatches' alarm as the NOTICE closes: the trip timed out.
		close: STOPWATCH,
		cues: notice_cues(),
	},
	// A quiet scan blip as a PROGRESS is typed through.
	progress_end: SCAN,
	row: {
		start: KEY,
		// The capacitor's low hum while the row types.
		during: { peak: 0.025, from_gain: 1, drone: { wave: 'triangle', hz: 110, to_hz: 110 } },
		beats: row_beats,
		// The clock tower's hand moving on as the row is through.
		end: CLUNK,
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
