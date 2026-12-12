import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_order } from './run-board-sound-codec-order'

// The sound demo's order: the user's list first, each sound once.

const { SOUND_ORDER } = run_board_sound_codec_order
const USER_LIST = ['HISS', 'BANG', 'RADAR_CLEAR', 'SELECT', 'WHINE', 'OVER_WHINE', 'CALL', 'ALERT']

describe('run_board_sound_codec_order', () => {
	it('starts with the user’s list and names each sound once', () => {
		expect(SOUND_ORDER.slice(0, USER_LIST.length)).toStrictEqual(USER_LIST)
		expect(new Set(SOUND_ORDER).size).toBe(SOUND_ORDER.length)
	})
})
