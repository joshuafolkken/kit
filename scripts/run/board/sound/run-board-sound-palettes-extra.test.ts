import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_palettes_extra } from './run-board-sound-palettes-extra'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_typing } from './run-board-sound-typing'
import { run_board_sound_voice } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#9096: the typing loop and typed end a board's voices write from two of its sounds.
// No WAV is written and no sound plays: the writer is stubbed. An add-on's palette is its own
// (`run-board-theme-addons.test.ts` checks an add-on's sound through kit).

const { voices_of } = run_board_sound_palettes_extra
const { beep } = run_board_sound_voice
const MS_PER_SECOND = 1000
const LETTER_MS = 50
const HZ = 440
const END_MS = 80
const PEAK = 0.1
const NAME = 'voices-test'

interface Track {
	name: string
	key: string
	ms: number
}

function ms_of(samples: { length: number }): number {
	return (samples.length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE
}

// The WAV writer stubbed: each track it was handed, by its name, key and length.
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

describe('run_board_sound_palettes_extra voices', () => {
	it('builds a board’s typing loop and its typed end from its letter and its end', () => {
		const tracks = written()
		const end = { peak: PEAK, layers: [[beep(HZ, END_MS, 'sine')]] }
		const voices = voices_of(NAME, end, end)

		expect(voices.typing_wav(LETTER_MS)).toBe(`/sounds/${NAME}-typing.wav`)
		expect(voices.typed_wav()).toBe(`/sounds/${NAME}-typed.wav`)
		expect(tracks).toStrictEqual([
			{
				name: `${NAME}-typing`,
				key: String(LETTER_MS),
				ms: LETTER_MS * run_board_sound_typing.TRILL_PAIRS,
			},
			{ name: `${NAME}-typed`, key: '', ms: END_MS },
		])
	})
})
