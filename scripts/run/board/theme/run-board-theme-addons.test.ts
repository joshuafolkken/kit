import { run_board_sound_name } from '#scripts/run/board/sound/run-board-sound-name'
import { run_board_sound_score } from '#scripts/run/board/sound/run-board-sound-score'
import { run_board_sound_shape } from '#scripts/run/board/sound/run-board-sound-shape'
import { run_board_sound_typing } from '#scripts/run/board/sound/run-board-sound-typing'
import { run_board_sound_voice } from '#scripts/run/board/sound/run-board-sound-voice'
import { run_board_sound_wav } from '#scripts/run/board/sound/run-board-sound-wav'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_host_state } from './host/run-board-theme-host-state'
import { run_board_theme_addons } from './run-board-theme-addons'

// The add-ons kit draws: each one's row of the theme definitions built from its data — kit writes its
// sound's WAVs, the add-on ships only the palette and two sounds — and its factory, read off the
// test-only add-on. No WAV is written: the writer is stubbed.

const { ADDONS, definition_of, defs_of, factories_of, sound_name_of } = run_board_theme_addons
const { ADDON } = run_board_theme_addon_fixture
const { TICK_MS, PEAK_TICKS, NOTICE_END } = run_board_theme_host_state
const MS_PER_SECOND = 1000
const LETTER_MS = 50
const LETTERS = 20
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
	it('holds no add-on, row or factory where kit’s own project installs none', () => {
		expect(ADDONS).toStrictEqual([])
		expect(defs_of()).toStrictEqual({})
		expect(factories_of()).toStrictEqual([])
	})
})

describe('run_board_theme_addons.definition_of', () => {
	it('builds the add-on’s row from its data', () => {
		const row = definition_of(ADDON)

		expect(row.intro).toBe(ADDON.def.intro)
		expect(row).not.toHaveProperty('name')
	})
})

describe('run_board_theme_addons.definition_of sound', () => {
	it('writes the typing loop and typed end from the add-on’s two sounds', () => {
		const tracks = written()
		const row = definition_of(ADDON)
		const name = sound_name_of(ADDON)

		expect(row.typing(LETTER_MS)).toBe(`/sounds/${name}-typing.wav`)
		expect(row.typed_end()).toBe(`/sounds/${name}-typed.wav`)
		expect(tracks.map((track) => [track.name, track.key])).toStrictEqual([
			[`${name}-typing`, String(LETTER_MS)],
			[`${name}-typed`, ''],
		])
		expect(tracks[0]?.ms).toBe(LETTER_MS * run_board_sound_typing.TRILL_PAIRS)
	})

	it('writes the typed end as long as the add-on’s end sound', () => {
		const tracks = written()
		const { end } = ADDON.def.sound

		definition_of(ADDON).typed_end()

		expect(tracks).toStrictEqual([
			{
				name: `${sound_name_of(ADDON)}-typed`,
				key: '',
				ms: ms_of(run_board_sound_voice.sound_samples(end)),
			},
		])
	})

	it('lays the palette’s NOTICE and ROW no longer than they show', () => {
		const tracks = written()
		const { palette } = ADDON.def.sound
		const score = run_board_sound_score.score_of({ ...palette, name: `${palette.name}-test` })

		score.notice()
		score.row(LETTERS)

		expect(tracks.map(({ ms }) => ms)).toStrictEqual([NOTICE_MS, LETTERS * TICK_MS])
	})
})

describe('run_board_theme_addons.sound_name_of', () => {
	it('names the sound after its palette', () => {
		expect(sound_name_of(ADDON).startsWith(`${ADDON.def.sound.palette.name}-`)).toBe(true)
	})

	it('names two add-ons that differ only in sound data apart', () => {
		const { sound } = ADDON.def
		const { end } = sound
		const edited = {
			...ADDON,
			def: { ...ADDON.def, sound: { ...sound, end: { ...end, peak: end.peak / 2 } } },
		}

		expect(sound_name_of(edited)).not.toBe(sound_name_of(ADDON))
	})

	it('names the same sound data apart by its code digest, and alike by the same digest', () => {
		const code = 'const a = 1'
		const one = { ...ADDON, code_digest: run_board_sound_name.digest(code) }
		const other = { ...ADDON, code_digest: run_board_sound_name.digest('const a = 2') }
		const again = { ...ADDON, code_digest: run_board_sound_name.digest(code) }

		expect(sound_name_of(one)).not.toBe(sound_name_of(other))
		expect(sound_name_of(one)).toBe(sound_name_of(again))
		expect(sound_name_of(one)).not.toBe(sound_name_of(ADDON))
	})

	it('names an add-on with no code digest all the same', () => {
		expect(sound_name_of(ADDON)).toMatch(/-[0-9a-f]+$/u)
	})
})
