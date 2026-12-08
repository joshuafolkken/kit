import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import { run_board_sound_shape } from '#scripts/run/board/sound/run-board-sound-shape'
import { run_board_sound_typing } from '#scripts/run/board/sound/run-board-sound-typing'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_addons } from './run-board-theme-addons'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_names } from './run-board-theme-names'

// The add-ons kit draws: each one's row of the theme definitions built from its data — kit writes its
// sound's WAVs, the add-on ships only the palette and two sounds — and its factory. No WAV is written:
// the writer is stubbed.

const { ADDONS, definition_of, defs_of, factories_of } = run_board_theme_addons
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const MS_PER_SECOND = 1000
const LETTER_MS = 50
const LETTERS = 20
// The ghost add-on's typed end: its rising chirp.
const GHOST_END_MS = 60
// The host's NOTICE on screen, one tick fewer than its peak and tail.
const NOTICE_MS = (PEAK_TICKS + NOTICE_END - 1) * TICK_MS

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

describe('run_board_theme_addons', () => {
	it('lists the add-ons in the names table’s order, after the built-in themes', () => {
		const values = ADDONS.map(({ value }) => value)

		expect(run_board_theme_names.THEMES.slice(-values.length)).toStrictEqual(values)
	})

	it('builds each add-on’s row from its data, and the definitions hold it', () => {
		const rows = defs_of()
		const defs = new Map(Object.entries(run_board_theme_defs.THEME_DEFS))

		for (const addon of ADDONS) {
			expect(rows[addon.value]?.name).toBe(addon.def.name)
			expect(rows[addon.value]?.intro).toBe(addon.def.intro)
			expect(defs.get(addon.value)?.name).toBe(addon.def.name)
		}
	})

	it('hands each add-on’s own factory to the registry', () => {
		expect(factories_of()).toStrictEqual(ADDONS.map((addon) => [addon.value, addon.factory]))
	})
})

describe('run_board_theme_addons.definition_of sound', () => {
	it.each(ADDONS)('writes $value’s typing loop and typed end from its two sounds', (addon) => {
		const tracks = written()
		const row = definition_of(addon)
		const { name } = addon.def.sound.palette

		expect(row.typing(LETTER_MS)).toBe(`/sounds/${name}-typing.wav`)
		expect(row.typed_end()).toBe(`/sounds/${name}-typed.wav`)
		expect(tracks.map((track) => [track.name, track.key])).toStrictEqual([
			[`${name}-typing`, String(LETTER_MS)],
			[`${name}-typed`, ''],
		])
		expect(tracks[0]?.ms).toBe(LETTER_MS * run_board_sound_typing.TRILL_PAIRS)
	})

	it('gives the ghost add-on its rising chirp as its typed end', () => {
		const tracks = written()

		run_board_theme_defs.THEME_DEFS.ghost.typed_end()

		expect(tracks).toStrictEqual([{ name: 'ghost-typed', key: '', ms: GHOST_END_MS }])
	})

	it.each(ADDONS)('lays $value’s NOTICE and ROW no longer than they show', (addon) => {
		const tracks = written()
		const { palette } = addon.def.sound
		const score = run_board_sound_score.score_of({ ...palette, name: `${palette.name}-test` })

		score.notice()
		score.row(LETTERS)

		expect(tracks.map(({ ms }) => ms)).toStrictEqual([NOTICE_MS, LETTERS * TICK_MS])
	})
})
