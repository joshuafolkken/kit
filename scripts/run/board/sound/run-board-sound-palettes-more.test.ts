import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_nixie } from './run-board-sound-nixie'
import { run_board_sound_palettes_more } from './run-board-sound-palettes-more'
import { run_board_sound_score } from './run-board-sound-score'
import { run_board_sound_shape, type Samples } from './run-board-sound-shape'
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
const { mixed, noise, tone } = run_board_sound_shape
// The click's and the settled digit's numbers, written apart from the palette.
const CLICK_NOISE_MS = 6
const CLICK_NOISE_DECAY_MS = 2
const CLICK_SEED = 8917
const RING_HZ = 180
const RING_MS = 30
const RING_DECAY_MS = 9
const RING_SHARE = 0.6
const SETTLE_HZ = 1568
const SETTLE_MS = 110
const SETTLE_DECAY_MS = 45
const OCTAVE_SHARE = 0.2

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

// The click built from the shape's primitives, apart from the palette: a noise attack under a low
// ring, the ring 0.6 of the mix.
function click_by_hand(): Samples {
	const attack = noise(CLICK_NOISE_MS, CLICK_NOISE_DECAY_MS, CLICK_SEED)
	const ring = tone({ hz: RING_HZ, ms: RING_MS, wave: 'sine', decay_ms: RING_DECAY_MS })

	return mixed(attack, ring, RING_SHARE)
}

// The settled digit built from the shape's primitives: a high tone with its octave, 0.2 of the mix.
function settle_by_hand(): Samples {
	const base = tone({ hz: SETTLE_HZ, ms: SETTLE_MS, wave: 'sine', decay_ms: SETTLE_DECAY_MS })
	const upper = tone({ hz: SETTLE_HZ * 2, ms: SETTLE_MS, wave: 'sine', decay_ms: SETTLE_DECAY_MS })

	return mixed(base, upper, OCTAVE_SHARE)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_palettes_more palettes', () => {
	it('blinks with nixie’s click and closes with its settled digit', () => {
		expect(NIXIE.notice.blink?.layers).toStrictEqual([[CLICK]])
		expect(NIXIE.notice.close?.layers).toStrictEqual([[SETTLE]])
	})

	it('sounds the click and the settled digit as built from the shape’s own tones and noise', () => {
		const { click, settle } = run_board_sound_nixie
		const { segment_samples } = run_board_sound_voice

		expect(segment_samples(CLICK)).toStrictEqual(click_by_hand())
		expect(segment_samples(SETTLE)).toStrictEqual(settle_by_hand())
		expect(click()).toStrictEqual(click_by_hand())
		expect(settle()).toStrictEqual(settle_by_hand())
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
