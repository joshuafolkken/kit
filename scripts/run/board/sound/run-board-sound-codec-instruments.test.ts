import { describe, expect, it } from 'vitest'
import { run_board_sound_codec_instruments } from './run-board-sound-codec-instruments'
import { run_board_sound_palettes_codec } from './run-board-sound-palettes-codec'

// The codec's SPU cues fitted as chip notes: each cue keyed on at least once, each note held a while;
// every SPU cue the sound demo plays fitted here. The rendered sounds are pinned by the score goldens.

const { CHIPS } = run_board_sound_codec_instruments
// The sound demo's cues played off the SPU: the typing's tick and the ROW's trill on the PSG.
const PSG_CUES = new Set(['TICK', 'TRILL'])
// The game over's whine: its dry chip, through the SPU's reverb in SOUND 1 and SOUND 3.
const FITTED_AS = new Map([['OVER_WHINE', 'OVER_WHINE_DRY']])

// The cues in the order the list held them before it was split per cue (2026-12-13), then the ones
// added after, in the order they came.
const CUE_ORDER = [
	'OVER_WHINE_DRY',
	'WHINE',
	'HISS',
	'CALL',
	'BANG',
	'RADAR_CLEAR',
	'COUNTDOWN',
	'CONFIRM_ON',
	'CONFIRM',
	'QB5',
	'CLOSE_TOP',
	'SELECT',
	'ALERT',
	'BLACKOUT',
	'ALERT_WHINE',
	'JOSH',
	'PO',
	'JOSH_1',
	'JOSH_2',
	'QB3',
	'DROP',
]

describe('run_board_sound_codec_instruments', () => {
	it('lists every cue in its order', () => {
		expect(Object.keys(CHIPS)).toStrictEqual(CUE_ORDER)
	})

	it('fits every SPU cue the sound demo plays', () => {
		const spu = run_board_sound_palettes_codec.SOUND_ORDER.filter((name) => !PSG_CUES.has(name))
		const fitted = new Set(Object.keys(CHIPS))

		expect(spu.filter((name) => !fitted.has(FITTED_AS.get(name) ?? name))).toStrictEqual([])
	})
})
