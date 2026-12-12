import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_rk800_data } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-data'
import { run_board_theme_rk800_tables } from '#scripts/run/board/theme/rk800/run-board-theme-rk800-tables'
import { describe, expect, it } from 'vitest'
import { run_board_sound_palettes_rk800 } from './run-board-sound-palettes-rk800'
import { run_board_sound_palettes_rk800_voice } from './run-board-sound-palettes-rk800-voice'
import type { Cue } from './run-board-sound-score'
import type { Samples } from './run-board-sound-shape'
import { run_board_sound_voice, type Sound } from './run-board-sound-voice'

// joshuafolkken/kit#9088: the rk800 OPENING's cues pinned one by one — each at its time and with its
// own peak and samples, built here from the literal frequencies, lengths and volumes — and the
// board's `appear`. No WAV is written and no sound plays.

const { RK800 } = run_board_sound_palettes_rk800
const { compound, menu_pad, partials, swell } = run_board_sound_palettes_rk800_voice
const { sound_samples } = run_board_sound_voice
const { TICK_MS } = run_board_theme_host_state
const { MENU, OPEN } = run_board_theme_rk800_data
const { ENTER } = run_board_theme_rk800_tables

const MENU_MS = OPEN.menu_from * TICK_MS
const CHAPTER_MS = OPEN.chapter_from * TICK_MS
const REVEAL_MS = OPEN.reveal_from * TICK_MS
const BARS_MS = (OPEN.menu_from + OPEN.ice_ticks) * TICK_MS
const BAR_STEP_MS = ENTER.step * TICK_MS
const PLATE_TICKS = ENTER.pause + ENTER.fade * 2
const PLATE_MS = BARS_MS + MENU.words.length * BAR_STEP_MS + PLATE_TICKS * TICK_MS
const CARD_MS = (OPEN.chapter_from + OPEN.slide) * TICK_MS

const HUM_VOLUME = 0.03
const CHANGE_VOLUME = 0.07
const PAD_VOLUME = 0.02
const CLICK_VOLUME = 0.05
const NOTE_VOLUME = 0.08
const APPEAR_VOLUME = 0.1

const HUM = compound(HUM_VOLUME, [0, 1, swell(MENU_MS, [215, 1])])
const CHANGE = compound(CHANGE_VOLUME, [0, 1, partials(1000, 450, [60, 1], [85, 0.8], [110, 0.6])])
const PAD = compound(PAD_VOLUME, [0, 1, menu_pad(CHAPTER_MS - MENU_MS)])
const CLICK = compound(CLICK_VOLUME, [0, 1, partials(40, 20, [180, 1], [240, 0.5])])
const PING = compound(NOTE_VOLUME, [0, 1, partials(90, 45, [8893, 1], [6374, 0.77])])
const CHIME = compound(NOTE_VOLUME, [0, 1, partials(2400, 1000, [9625, 1], [7084, 0.8])])
const APPEAR = compound(APPEAR_VOLUME, [0, 1, swell(2200, [237, 1], [323, 0.7])])

// Each cue the OPENING lays, in the order it lays them: its time and the sound it makes.
const EXPECTED: ReadonlyArray<readonly [number, Sound]> = [
	[0, HUM],
	[MENU_MS, CHANGE],
	[CHAPTER_MS, CHANGE],
	[REVEAL_MS, CHANGE],
	[MENU_MS, PAD],
	...MENU.words.map((_word, index): readonly [number, Sound] => [
		BARS_MS + index * BAR_STEP_MS,
		CLICK,
	]),
	[PLATE_MS, PING],
	[CARD_MS, CHIME],
]

function cues_of(): ReadonlyArray<Cue> {
	return RK800.opening_cues ?? []
}

function made_of(sound: Sound): { peak: number; samples: Samples } {
	return { peak: sound.peak, samples: sound_samples(sound) }
}

describe('run_board_sound_palettes_rk800 OPENING cues', () => {
	it('lays each cue at its time', () => {
		expect(cues_of().map(({ at_ms }) => at_ms)).toStrictEqual(EXPECTED.map(([at_ms]) => at_ms))
	})

	it('gives each cue its own volume, length and tones', () => {
		expect(cues_of().map(({ sound }) => made_of(sound))).toStrictEqual(
			EXPECTED.map(([, sound]) => made_of(sound)),
		)
	})

	it('lets the board appear on a swell of 237 and 323 Hz over 2200 ms at 0.1', () => {
		expect(made_of(RK800.appear)).toStrictEqual(made_of(APPEAR))
	})
})
