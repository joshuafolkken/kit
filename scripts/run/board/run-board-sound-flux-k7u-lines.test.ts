import { describe, expect, it } from 'vitest'
import { run_board_sound_flux_k7u } from './run-board-sound-flux-k7u'
import { run_board_sound_flux_k7u_lines } from './run-board-sound-flux-k7u-lines'

// The k7u pass's pitched events: the pi-ko, three runs of four pulses, the high line cut on the second
// flash and the two sweeps into the jump.

const { BEEP_STARTS, LINE_CUT_MS, SWEEPS } = run_board_sound_flux_k7u_lines

describe('run_board_sound_flux_k7u_lines', () => {
	it('keys three runs of four pulses, in order, before the zap', () => {
		expect(BEEP_STARTS).toHaveLength(12)
		expect(BEEP_STARTS.toSorted((first, second) => first - second)).toStrictEqual(BEEP_STARTS)
		expect(BEEP_STARTS.every((at) => at < run_board_sound_flux_k7u.ZAP_MS)).toBe(true)
	})

	it('cuts the high line on the second flash and sweeps twice into the jump', () => {
		expect(run_board_sound_flux_k7u.SECOND_FLASH_MS).toBe(LINE_CUT_MS)
		expect(SWEEPS).toHaveLength(2)
	})
})
