import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_score, type Palette } from './run-board-sound-score'
import { run_board_sound_voice } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// A board whose appearing has no sound (the skynet films cut back to the board in silence): its score
// renders nothing for it, so a store that holds every other sound holds all the theme sounds and the
// preparer's sweep of a full store renders nothing. The writer is stubbed; nothing is written.

const { beep } = run_board_sound_voice
const SOUND = { peak: 0.2, layers: [[beep(440, 60, 'sine')]] }
const BED = { peak: 0.2, from_gain: 0 }

function palette_of(name: string, appear: Palette['appear']): Palette {
	return {
		name,
		notice: { call: SOUND, bed: BED, peak: SOUND, close: SOUND },
		row: { start: SOUND, during: BED, end: SOUND },
		appear,
		vanish: SOUND,
	}
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_score.score_of a silent appearing', () => {
	it('renders nothing and plays nothing for a sound of no layers', () => {
		const resolved = vi.spyOn(run_board_sound_wav, 'resolved_samples')
		const score = run_board_sound_score.score_of(
			palette_of('silent-appear', { peak: 0, layers: [] }),
		)

		expect(score.appear()).toBeUndefined()
		expect(resolved).not.toHaveBeenCalled()
	})

	it('still renders an appearing that has a sound', () => {
		const file = '/sounds/appear.wav'
		const resolved = vi.spyOn(run_board_sound_wav, 'resolved_samples').mockReturnValue(file)
		const score = run_board_sound_score.score_of(palette_of('sounding-appear', SOUND))

		expect(score.appear()).toBe(file)
		expect(resolved).toHaveBeenCalledTimes(1)
	})
})
