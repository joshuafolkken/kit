import { run_board_theme_flux_fixture } from '#scripts/run/board/theme/flux/run-board-theme-flux-fixture'
import { run_board_theme_flux_motion } from '#scripts/run/board/theme/flux/run-board-theme-flux-motion'
import { run_board_theme_flux_parts } from '#scripts/run/board/theme/flux/run-board-theme-flux-parts'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { describe, expect, it, vi } from 'vitest'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import { run_board_sound_palettes_flux } from './run-board-sound-palettes-flux'
import { run_board_sound_score, type Palette } from './run-board-sound-score'
import { run_board_sound_voice } from './run-board-sound-voice'
import { run_board_sound_wav, type SampledSound } from './run-board-sound-wav'

// The flux board's palette: each event's sounds on its picture's moments, the scene's sounds only.

const { FLUX, INTRO_FROM_MS } = run_board_sound_palettes_flux
const { TICK_MS } = run_board_theme_host_state
const { INTRO_AT, ending_of, opening_of } = run_board_theme_flux_parts
const { CONTEXT } = run_board_theme_flux_fixture
const opening_ticks = opening_of(CONTEXT).ticks
const ending_ticks = ending_of(CONTEXT).ticks
const { SWITCH_ON_MS } = run_board_sound_flux_switch_on
const { sample_at } = run_board_sound_voice
const ROW_LETTERS = 60
const FULL_SCALE = 32_767
// The crackle's loudest in the ROW's samples, where the track keeps its levels.
const CRACKLE_PCM = 0.031 * FULL_SCALE

function loudest(values: Pcm | ReadonlyArray<number>): number {
	let top = 0

	for (const value of values) {
		top = Math.max(top, Math.abs(value))
	}

	return top
}

type Pcm = ReturnType<SampledSound['render']>

// The palette with its ROW as it is but for the crackle.
const { start, during, end, ring_ms = 0 } = FLUX.row
const UNBEATEN: Palette = { ...FLUX, name: 'flux-plain', row: { start, during, end, ring_ms } }

// A ROW's samples as its WAV would hold them: rendered in memory, nothing written.
function row_pcm(palette: Palette): Pcm {
	let pcm: Pcm = new Int16Array()
	const resolved = vi
		.spyOn(run_board_sound_wav, 'resolved_samples')
		.mockImplementation((sound: SampledSound) => {
			pcm = sound.render()

			return 'rendered'
		})

	run_board_sound_score.score_of(palette).row(ROW_LETTERS)
	resolved.mockRestore()

	return pcm
}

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

describe('run_board_sound_palettes_flux — the ROW’s crackle', () => {
	it('lays it under the ROW’s level', () => {
		const [cue] = FLUX.row.beats?.(ROW_LETTERS, '') ?? []

		expect(cue?.sound.peak).toBe(0.031)
		expect(cue?.sound.peak).toBeLessThan(FLUX.row.start.peak)
	})

	it('keeps the switch-on the ROW’s loudest, the crackle added and nothing else moved', () => {
		const crackled = row_pcm({ ...FLUX, name: 'flux-crackled' })
		const plain = row_pcm(UNBEATEN)
		const [from, to] = [sample_at(SWITCH_ON_MS), sample_at(ROW_LETTERS * TICK_MS)]
		const added = Array.from(crackled, (value, index) => value - (plain[index] ?? 0))
		const outside = [...added.slice(0, from), ...added.slice(to)]

		expect(loudest(crackled.subarray(0, from))).toBe(loudest(plain))
		expect(loudest(crackled)).toBe(loudest(plain))
		expect(loudest(outside)).toBeLessThanOrEqual(1)
		expect(loudest(added.slice(from, to))).toBeCloseTo(CRACKLE_PCM, -2)
	})
})
