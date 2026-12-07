import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_flux } from './run-board-sound-palettes-flux'
import { run_board_theme_flux_fixture } from './run-board-theme-flux-fixture'
import { run_board_theme_flux_motion } from './run-board-theme-flux-motion'
import { run_board_theme_flux_parts } from './run-board-theme-flux-parts'
import { run_board_theme_host_state } from './run-board-theme-host-state'

// The flux board's palette: each event's sounds on its picture's moments, the scene's sounds only.

const { FLUX, INTRO_FROM_MS } = run_board_sound_palettes_flux
const { TICK_MS } = run_board_theme_host_state
const { INTRO_AT, ending_of, opening_of } = run_board_theme_flux_parts
const { CONTEXT } = run_board_theme_flux_fixture
const opening_ticks = opening_of(CONTEXT).ticks
const ending_ticks = ending_of(CONTEXT).ticks

describe('run_board_sound_palettes_flux', () => {
	it('peaks the NOTICE on the pass’s jump, with no call and no close the scene lacks', () => {
		expect(FLUX.name).toBe('flux')
		expect(FLUX.notice.peak_ticks).toBe(run_board_theme_flux_motion.JUMP_TICKS)
		expect([FLUX.notice.call.peak, FLUX.notice.close.peak]).toStrictEqual([0, 0])
	})

	it('lays every OPENING cue within the opening, the keypad line’s from its typing', () => {
		expect(INTRO_FROM_MS).toBe(INTRO_AT * TICK_MS)
		expect(FLUX.opening_cues?.every(({ at_ms }) => at_ms < opening_ticks * TICK_MS)).toBe(true)
	})

	it('plays the RE-ENTRY as the ENDING’s one sound, at its flash', () => {
		expect(FLUX.ending_cues).toHaveLength(1)
		expect(FLUX.ending_cues?.[0]?.at_ms).toBeLessThan(ending_ticks * TICK_MS)
	})

	it('beeps a PROGRESS within its typing', () => {
		const letters = 30

		expect(FLUX.progress_cues?.(letters).every(({ at_ms }) => at_ms < letters * TICK_MS)).toBe(true)
	})
})
