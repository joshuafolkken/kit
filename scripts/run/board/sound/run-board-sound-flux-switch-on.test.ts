import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_switch_on } from './run-board-sound-flux-switch-on'
import { run_board_sound_voice } from './run-board-sound-voice'

// The time circuits' switch-on: its crackle, its whine and its falling lines, the same every time.

const { SWITCH_ON_MS, switch_on_layers } = run_board_sound_flux_switch_on

describe('run_board_sound_flux_switch_on', () => {
	it('layers the crackle, the whine and the lines', () => {
		expect(switch_on_layers().length).toBeGreaterThanOrEqual(3)
		expect(SWITCH_ON_MS).toBeGreaterThan(0)
	})

	it('renders the same samples every time', () => {
		const once = run_board_sound_voice.sound_samples({ peak: 1, layers: switch_on_layers() })
		const again = run_board_sound_voice.sound_samples({ peak: 1, layers: switch_on_layers() })

		expect(again).toStrictEqual(once)
		expect(once.some((value) => value !== 0)).toBe(true)
	})
})
