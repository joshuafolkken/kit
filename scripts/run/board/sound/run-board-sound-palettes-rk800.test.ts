import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_rk800_analysis } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-analysis'
import { run_board_theme_rk800_data } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-data'
import { run_board_theme_rk800_guide } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-guide'
import { run_board_theme_rk800_notice } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-notice'
import { run_board_theme_rk800_tables } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-tables'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_sound_palettes_rk800 } from './run-board-sound-palettes-rk800'
import { run_board_sound_palettes_rk800_scan } from './run-board-sound-palettes-rk800-scan'
import { run_board_sound_score, type Cue } from './run-board-sound-score'
import { run_board_sound_shape } from './run-board-sound-shape'
import { run_board_sound_typing } from './run-board-sound-typing'
import { run_board_sound_wav } from './run-board-sound-wav'

// joshuafolkken/kit#9096: the rk800 board's palette — its NOTICE as long as the host shows it with
// its cues past the peak, a ROW's beats clue by clue of the row's own words and its end ringing past
// the letters, the OPENING's and ENDING's cues, and its voices. No WAV is written and no sound plays.

const { RK800, RK800_VOICES } = run_board_sound_palettes_rk800
const SCAN = run_board_sound_palettes_rk800_scan
const { score_of } = run_board_sound_score
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const { FINISH } = run_board_theme_rk800_analysis.parts
const { MENU, STAMP } = run_board_theme_rk800_data
const { caption_tick } = run_board_theme_rk800_guide
const { ACTS } = run_board_theme_rk800_notice
const { RESULTS } = run_board_theme_rk800_tables
const MS_PER_SECOND = 1000
const LETTER_MS = 50
const LETTERS = 40
const PART_MS = 6000
// The end's ring past the letters; the typed end's ping.
const RING_MS = STAMP.tail * TICK_MS
const PROGRESS_RING_MS = 1000
const GAUGE_STEPS = 19
const TYPED_MS = 90
// A lane whose row gives three clues — its state, its number and its title — typing long enough for
// the objective's menu to stay its full 42 ticks, a hundred letters past it.
const LANE_TEXT = 'IP 8917 P1 Fix the board'
const LANE_LETTERS = 142
const CLUES = 3
// A ROW's beats besides its clues': scan mode entered, the prompt, recon found and its low end, and
// the stamp.
const ROW_OTHERS = 5
// The host's NOTICE on screen, one tick fewer than its peak and tail.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS
// The OPENING's cues besides a click a menu bar: the hum, three screen changes, the menu pad, the
// plate's ping and the chapter card's chime.
const OPENING_OTHERS = 7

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

function beats_of(letters: number, text: string): ReadonlyArray<Cue> {
	return RK800.row.beats?.(letters, text) ?? []
}

function times_of(cues: ReadonlyArray<Cue>, sound: Cue['sound']): Array<number> {
	return cues.filter((cue) => cue.sound === sound).map(({ at_ms }) => at_ms)
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('run_board_sound_palettes_rk800 NOTICE', () => {
	it('names the palette and lasts its NOTICE as the host shows it', () => {
		expect(RK800.name).toBe('rk800')
		expect(RK800.notice.ms).toBe(NOTICE_MS)
	})

	it('lays no afterglow: the held lines from the start, then the colour and the objective past the peak', () => {
		const times = (RK800.notice.cues ?? []).map(({ at_ms }) => at_ms)

		expect(RK800.notice.after_peak).toBeUndefined()
		expect(times.toSorted((left, right) => left - right)).toStrictEqual([
			0,
			0,
			(PEAK_TICKS + ACTS.colour) * TICK_MS,
			(PEAK_TICKS + ACTS.objective) * TICK_MS,
		])
	})
})

describe('run_board_sound_palettes_rk800 ROW', () => {
	it('reads each clue of the row’s words: the reticle, the gauge’s steps, then analysis complete', () => {
		const beats = beats_of(LANE_LETTERS, LANE_TEXT)
		const completes = [SCAN.ANALYSIS_COMPLETE, SCAN.ANALYSIS_COMPLETE_HOPS]

		expect(beats).toHaveLength(CLUES * (GAUGE_STEPS + 2) + ROW_OTHERS)
		expect(times_of(beats, SCAN.RETICLE_LAND)).toHaveLength(CLUES)
		expect(completes.map((sound) => times_of(beats, sound))).toStrictEqual([[2850, 4350], [3600]])
		expect(times_of(beats, SCAN.RECONSTRUCT_PROMPT)).toStrictEqual([4550])
	})

	it('confirms the first clue and stamps its caption in the reconstruction', () => {
		const beats = beats_of(LANE_LETTERS, LANE_TEXT)

		expect(times_of(beats, SCAN.RECON_FOUND)).toStrictEqual([5850])
		expect(times_of(beats, SCAN.RECON_FOUND_LOW)).toStrictEqual([5850])
		expect(times_of(beats, SCAN.STAMP_TEXT)).toStrictEqual([caption_tick(LANE_LETTERS) * TICK_MS])
	})

	it('goes straight to the reconstruction, with no prompt, for a row that gives no clue', () => {
		const sounds = beats_of(LANE_LETTERS, '').map(({ sound }) => sound)

		expect(sounds).toStrictEqual([
			SCAN.MODE_ENTER,
			SCAN.RECON_FOUND,
			SCAN.STAMP_TEXT,
			SCAN.RECON_FOUND_LOW,
		])
	})

	it('keys a row’s track by how many clues its words give', () => {
		expect(['', LANE_TEXT].map((text) => RK800.row.words_key?.(text))).toStrictEqual(['0', '3'])
	})

	it('rings its end past the letters', () => {
		const tracks = written()

		score_of({ ...RK800, name: 'rk800-row-test' }).row(LETTERS)

		expect(RK800.row.ring_ms).toBe(RING_MS)
		expect(tracks.map(({ ms }) => ms)).toStrictEqual([LETTERS * TICK_MS + RING_MS])
	})
})

describe('run_board_sound_palettes_rk800 ROW start', () => {
	it('enters scan mode as the row’s first beat, its start silent', () => {
		const [first] = beats_of(LANE_LETTERS, LANE_TEXT)

		expect(first).toStrictEqual({ at_ms: 0, sound: SCAN.MODE_ENTER })
		expect(RK800.row.start.layers).toStrictEqual([])
	})
})

describe('run_board_sound_palettes_rk800 PROGRESS', () => {
	it('enters the scan at the start, lands the reticle, steps the gauge with the bar and prompts after the line', () => {
		const times = (RK800.progress_cues?.(LETTERS) ?? []).map(({ at_ms }) => at_ms)

		expect(times).toHaveLength(GAUGE_STEPS + 3)
		expect(times[0]).toBe(0)
		expect(times[1]).toBeGreaterThan(0)
		expect(times[GAUGE_STEPS + 1]).toBe(LETTERS * TICK_MS)
		expect(times.at(-1)).toBeGreaterThan(LETTERS * TICK_MS)
	})

	it('sounds the prompt as the picture starts typing its word, the fade’s ticks after the line', () => {
		const cues = RK800.progress_cues?.(LETTERS) ?? []

		expect(times_of(cues, SCAN.RECONSTRUCT_PROMPT)).toStrictEqual([
			(LETTERS + FINISH.fade) * TICK_MS,
		])
	})

	it('rings analysis complete past the letters', () => {
		const tracks = written()

		score_of({ ...RK800, name: 'rk800-progress-test' }).progress(LETTERS)

		expect(tracks.map(({ ms }) => ms)).toStrictEqual([LETTERS * TICK_MS + PROGRESS_RING_MS])
	})
})

describe('run_board_sound_palettes_rk800 parts', () => {
	it('cues the OPENING from its start, a click a menu bar', () => {
		const cues = RK800.opening_cues ?? []

		expect(cues).toHaveLength(OPENING_OTHERS + MENU.words.length)
		expect(cues[0]?.at_ms).toBe(0)
	})

	it('cues the ENDING’s swell from its start and UI sound two as the numbers come', () => {
		const times = (RK800.ending_cues ?? []).map(({ at_ms }) => at_ms)

		expect(times).toStrictEqual([0, RESULTS.first_from * TICK_MS])
	})

	it('lays the NOTICE, the OPENING and the ENDING no longer than they show', () => {
		const tracks = written()
		const score = score_of({ ...RK800, name: 'rk800-part-test' })

		score.notice()
		score.part('opening', PART_MS)
		score.part('ending', PART_MS)

		expect(tracks.map(({ ms }) => ms)).toStrictEqual([NOTICE_MS, PART_MS, PART_MS])
	})
})

describe('run_board_sound_palettes_rk800 voices', () => {
	it('writes the typing loop and the typed end', () => {
		const tracks = written()

		RK800_VOICES.typing_wav(LETTER_MS)
		RK800_VOICES.typed_wav()

		expect(tracks).toStrictEqual([
			{ name: 'rk800-typing', ms: LETTER_MS * run_board_sound_typing.TRILL_PAIRS },
			{ name: 'rk800-typed', ms: TYPED_MS },
		])
	})
})
