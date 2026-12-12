import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_codec } from './run-board-sound-codec'
import { run_board_sound_codec_variant } from './run-board-sound-codec-variant'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_typing } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#8917: the codec theme's voice — the MSX Metal Gear's tick, pressed every second
// letter so the ticks stay apart. No WAV is written: the writer is stubbed.

const { tick, typing_wav } = run_board_sound_codec
const MS_PER_SECOND = 1000
const LETTER_MS = 50
// The tick sounds every second letter.
const TICK_EVERY = 2
// The clip's tick dies within this.
const TICK_MAX_MS = 100

interface Track {
	name: string
	key: string
	ms: number
}

function ms_of(samples: { length: number }): number {
	return (samples.length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE
}

function written(): Array<Track> {
	const tracks: Array<Track> = []

	vi.spyOn(run_board_sound_wav, 'resolved_samples').mockImplementation((track) => {
		tracks.push({ name: track.name, key: track.key, ms: ms_of(track.render()) })

		return `/sounds/${track.name}.wav`
	})

	return tracks
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_codec voice', () => {
	it('ticks short and the same every time', () => {
		const samples = tick()

		expect(ms_of(samples)).toBeGreaterThan(0)
		expect(ms_of(samples)).toBeLessThan(TICK_MAX_MS)
		expect(tick()).toStrictEqual(samples)
	})

	it('types a tick every second letter, keyed apart from a tick each letter', () => {
		const tracks = written()

		typing_wav(LETTER_MS)

		expect(tracks).toStrictEqual([
			{
				name: 'codec-typing',
				key: `${String(LETTER_MS)}x${String(TICK_EVERY)}`,
				ms: LETTER_MS * run_board_sound_typing.TRILL_PAIRS,
			},
		])
	})

	it('types SOUND 2 and SOUND 3 into WAVs of their own', () => {
		written()

		const typed = ['2', '3'].map((variant) =>
			run_board_sound_codec_variant.within(variant, () => typing_wav(LETTER_MS)),
		)

		expect(typed).toStrictEqual(['/sounds/codec-2-typing.wav', '/sounds/codec-3-typing.wav'])
	})
})
