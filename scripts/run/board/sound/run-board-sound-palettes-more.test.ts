import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_nixie } from './run-board-sound-nixie'
import { run_board_sound_palettes_more } from './run-board-sound-palettes-more'
import { run_board_sound_score } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_voice } from './run-board-sound-voice'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#8917: the other boards' palettes — nixie. No WAV is written and no sound plays:
// the writer is stubbed.

const { CLICK, NIXIE, SETTLE } = run_board_sound_palettes_more
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const MS_PER_SECOND = 1000
const LETTERS = 20
// The host's NOTICE on screen, one tick fewer than its peak and tail.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS

interface Track {
	name: string
	ms: number
}

function ms_of(samples: { length: number }): number {
	return (samples.length * MS_PER_SECOND) / run_board_sound_shape.SAMPLE_RATE
}

// The WAV writer stubbed: each track it was handed, by its name and length.
function written(): Array<Track> {
	const tracks: Array<Track> = []

	vi.spyOn(run_board_sound_wav, 'resolved_samples').mockImplementation((track) => {
		tracks.push({ name: track.name, ms: ms_of(track.render()) })

		return `/sounds/${track.name}.wav`
	})

	return tracks
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_palettes_more palettes', () => {
	it('blinks with nixie’s click and closes with its settled digit', () => {
		const { click, settle } = run_board_sound_nixie
		const { segment_samples } = run_board_sound_voice

		expect(NIXIE.notice.blink?.layers).toStrictEqual([[CLICK]])
		expect(NIXIE.notice.close?.layers).toStrictEqual([[SETTLE]])
		expect(segment_samples(CLICK)).toStrictEqual(click())
		expect(segment_samples(SETTLE)).toStrictEqual(settle())
	})

	it('names the palette after its theme', () => {
		expect(NIXIE.name).toBe('nixie')
	})

	it('lays the nixie NOTICE and ROW no longer than they show', () => {
		const tracks = written()
		const score = run_board_sound_score.score_of({ ...NIXIE, name: 'nixie-test' })

		score.notice()
		score.row(LETTERS)

		expect(tracks.map(({ ms }) => ms)).toStrictEqual([NOTICE_MS, LETTERS * TICK_MS])
	})
})
