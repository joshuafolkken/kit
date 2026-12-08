import { run_board_header_trace } from '#scripts/run/board/run-board-header-trace'
import { run_board_sound_click_wav } from '#scripts/run/board/sound/run-board-sound-click-wav'
import { run_board_sound_codec } from '#scripts/run/board/sound/run-board-sound-codec'
import { run_board_sound_keypad } from '#scripts/run/board/sound/run-board-sound-keypad'
import { run_board_sound_nixie } from '#scripts/run/board/sound/run-board-sound-nixie'
import { run_board_sound_palettes_film } from '#scripts/run/board/sound/run-board-sound-palettes-film'
import { run_board_sound_palettes_more } from '#scripts/run/board/sound/run-board-sound-palettes-more'
import { run_board_sound_palettes_skynet } from '#scripts/run/board/sound/run-board-sound-palettes-skynet'
import { run_board_sound_typing } from '#scripts/run/board/sound/run-board-sound-typing'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { run_board_theme_ghost_addon } from './ghost/run-board-theme-ghost-addon'
import { run_board_theme_magi_data } from './magi/run-board-theme-magi-data'
import { run_board_theme } from './run-board-theme'
import { run_board_theme_defs } from './run-board-theme-defs'
import { run_board_theme_names } from './run-board-theme-names'

// joshuafolkken/kit#8349: each theme is one row of a table, and the theme values the CLI and the worker
// accept are its keys. joshuafolkken/kit#8917: the values are the boards' names after `josh-`, the works'
// titles their aliases, and the base every theme draws over is one palette.

const { BASE_LOOK, THEMES, THEME_ALIASES, THEME_DEFS, row_of } = run_board_theme_defs
// joshuafolkken/kit#8917: the four works the demo added each type and end in their own voice.
const OWN_VOICES = [
	['codec', run_board_sound_codec],
	['nixie', run_board_sound_nixie],
	['skynet', run_board_sound_palettes_skynet.SKYNET_VOICES],
] as const
// Issue 4-2: every alias and the value it names.
const ALIASES = [
	['wargames', 'wopr'],
	['matrix', 'trace'],
	['bttf', 'flux'],
	['backtothefuture', 'flux'],
	['metalgear', 'codec'],
	['mgs', 'codec'],
	['steinsgate', 'nixie'],
	['sg', 'nixie'],
	['terminator', 'skynet'],
	['evangelion', 'magi'],
	['eva', 'magi'],
	['detroit', 'rk800'],
	['dbh', 'rk800'],
	['division', 'isac'],
	['shd', 'isac'],
	['gits', 'ghost'],
	['shell', 'ghost'],
] as const

describe('run_board_theme_defs.THEMES', () => {
	it('names the ten works by their board names after josh-, in the demo key order', () => {
		expect(THEMES).toStrictEqual([
			'wopr',
			'trace',
			'flux',
			'codec',
			'nixie',
			'skynet',
			'magi',
			'rk800',
			'isac',
			'ghost',
		])
	})

	it('names every row of the table, in its order', () => {
		expect(THEMES).toStrictEqual(Object.keys(THEME_DEFS))
	})

	it('is the list the CLI and the worker check a theme name against', () => {
		expect(run_board_theme.THEMES).toBe(THEMES)
	})

	it.each(THEMES)('names the %s board josh-%s', (theme) => {
		expect(row_of(theme).name).toBe(`josh-${theme}`)
	})

	it('holds rk800 as a value, its board josh-rk800', () => {
		expect(THEMES).toContain('rk800')
		expect(THEME_DEFS.rk800.name).toBe('josh-rk800')
	})

	it('holds deviant as neither a value nor an alias', () => {
		expect(Object.keys(THEME_DEFS)).not.toContain('deviant')
		expect(THEME_ALIASES.has('deviant')).toBe(false)
	})
})

describe('run_board_theme_defs.THEME_ALIASES', () => {
	it.each(ALIASES)('reads %s as %s', (alias, value) => {
		expect(THEME_ALIASES.get(alias)).toBe(value)
	})

	it('holds every alias once and no value as an alias', () => {
		expect([...THEME_ALIASES.keys()]).toStrictEqual(ALIASES.map(([alias]) => alias))
		expect(THEMES.filter((theme) => THEME_ALIASES.has(theme))).toStrictEqual([])
	})
})

// joshuafolkken/kit#9522: with no add-on installed, the values and aliases are the names table's.
describe('run_board_theme_defs names', () => {
	it('holds the names table’s values and aliases where no add-on is installed', () => {
		expect(THEMES).toStrictEqual(run_board_theme_names.THEMES)
		expect(THEME_ALIASES).toStrictEqual(run_board_theme_names.THEME_ALIASES)
	})

	it('gives a list the worker check accepts a theme from', () => {
		expect(z.enum(THEMES).parse('ghost')).toBe('ghost')
	})
})

// joshuafolkken/kit#8365: each row names the voice its typing loops; Issue 4-3: the existing three keep
// theirs, and the four works the demo added type in the wargames teletype.
describe('run_board_theme_defs.THEME_DEFS voice', () => {
	it('types wopr to the teletype trill and trace to the key click', () => {
		expect(THEME_DEFS.wopr.typing).toBe(run_board_sound_typing.teletype_wav)
		expect(THEME_DEFS.trace.typing).toBe(run_board_sound_click_wav.typing_wav)
	})

	// joshuafolkken/kit#8731: flux types to the keypad; once typed through it sounds nothing more.
	it('ac-f9b98b75 types every flux row to the keypad and ends each typed line in silence', () => {
		expect(THEME_DEFS.flux.typing).toBe(run_board_sound_keypad.typing_wav)
		expect(THEME_DEFS.flux.typed_end()).toBeUndefined()
	})

	it('ends a wopr line in its own typed end and a trace line in none', () => {
		expect(THEME_DEFS.wopr.typed_end).toBe(run_board_sound_palettes_film.wopr_typed_wav)
		expect(THEME_DEFS.trace.typed_end()).toBeUndefined()
	})

	it.each(OWN_VOICES)('types %s in its own voice, its opening timed as wopr', (theme, voice) => {
		const { intro, typing, typed_end } = THEME_DEFS[theme]

		expect({ intro, typing, typed_end }).toStrictEqual({
			intro: THEME_DEFS.wopr.intro,
			typing: voice.typing_wav,
			typed_end: voice.typed_wav,
		})
	})
})

describe('run_board_theme_defs.THEME_DEFS magi voice', () => {
	it('types magi in its own voice, its opening counting its own title', () => {
		const { magi } = THEME_DEFS

		expect(magi.typing).toBe(run_board_sound_palettes_more.magi_typing_wav)
		expect(magi.typed_end).toBe(run_board_sound_palettes_more.magi_typed_wav)
		expect(magi.intro).toStrictEqual({
			line: run_board_theme_magi_data.MAGI_OPEN.title,
			letter_ms: THEME_DEFS.wopr.intro.letter_ms,
		})
	})

	it('keeps the openings the three themes sounded before', () => {
		expect(THEME_DEFS.wopr.intro).toStrictEqual({ line: 'SHALL WE PLAY A GAME?', letter_ms: 50 })
		expect(THEME_DEFS.trace.intro.leads?.lines).toHaveLength(3)
		expect(THEME_DEFS.flux.intro.line).toBe(run_board_sound_keypad.LINE)
	})
})

// The one lookup of a theme's row: a value the board holds has one; one it does not is a defect.
describe('run_board_theme_defs.row_of', () => {
	it.each(THEMES)('reads %s’s row from the table', (theme) => {
		expect(row_of(theme)).toBe(new Map(Object.entries(THEME_DEFS)).get(theme))
	})

	it('fails naming a value with no row', () => {
		expect(() => row_of('unheard')).toThrow('no theme definition for "unheard"')
	})
})

// The testing entry's motion check takes in an add-on kit did not load; a value kit holds keeps its row.
describe('run_board_theme_defs.admit', () => {
	const ghost = run_board_theme_ghost_addon.ADDON

	it('takes in a row for an add-on value kit does not hold', () => {
		run_board_theme_defs.admit({ ...ghost, value: 'admitted' })

		expect(row_of('admitted').name).toBe(ghost.def.name)
	})

	it('keeps the row a value already has', () => {
		const before = row_of('wopr')

		run_board_theme_defs.admit({ ...ghost, value: 'wopr' })

		expect(row_of('wopr')).toBe(before)
	})
})

// joshuafolkken/kit#8917: the base every theme draws over, in the palette the host reads back as roles.
describe('run_board_theme_defs.BASE_LOOK', () => {
	it('draws the green phosphor body, its rules and the TRACE field', () => {
		const { SHADES } = run_board_header_trace

		expect(BASE_LOOK.paint).toBe(SHADES.body)
		expect(BASE_LOOK.rule).toStrictEqual({ dash: SHADES.dark, text: SHADES.mid })
		expect(BASE_LOOK.alert).toBe(run_board_header_trace.field_of)
	})
})
