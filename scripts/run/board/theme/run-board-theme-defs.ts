import { run_board_header_trace } from '#scripts/run/board/run-board-header-trace'
import type { Paint } from '#scripts/run/board/run-board-labels'
import { run_board_sound_click } from '#scripts/run/board/sound/run-board-sound-click'
import { run_board_sound_codec } from '#scripts/run/board/sound/run-board-sound-codec'
import { run_board_sound_keypad } from '#scripts/run/board/sound/run-board-sound-keypad'
import { run_board_sound_nixie } from '#scripts/run/board/sound/run-board-sound-nixie'
import { run_board_sound_palettes_codec } from '#scripts/run/board/sound/run-board-sound-palettes-codec'
import { run_board_sound_palettes_extra } from '#scripts/run/board/sound/run-board-sound-palettes-extra'
import { run_board_sound_palettes_film } from '#scripts/run/board/sound/run-board-sound-palettes-film'
import { run_board_sound_palettes_flux } from '#scripts/run/board/sound/run-board-sound-palettes-flux'
import { run_board_sound_palettes_more } from '#scripts/run/board/sound/run-board-sound-palettes-more'
import { run_board_sound_palettes_rk800 } from '#scripts/run/board/sound/run-board-sound-palettes-rk800'
import { run_board_sound_palettes_skynet } from '#scripts/run/board/sound/run-board-sound-palettes-skynet'
import {
	run_board_sound_score,
	type Palette,
	type Score,
} from '#scripts/run/board/sound/run-board-sound-score'
import { run_board_sound_typing } from '#scripts/run/board/sound/run-board-sound-typing'
import { run_board_theme_flux_data } from './flux/run-board-theme-flux-data'
import { run_board_theme_ghost_data } from './ghost/run-board-theme-ghost-data'
import { run_board_theme_isac_data } from './isac/run-board-theme-isac-data'
import { run_board_theme_magi_data } from './magi/run-board-theme-magi-data'
import { run_board_theme_rk800_data } from './rk800/run-board-theme-rk800-data'
import { run_board_theme_names, type Theme } from './run-board-theme-names'
import { run_board_theme_tones } from './run-board-theme-tones'
import { run_board_theme_wopr_data } from './wopr/run-board-theme-wopr-data'

// joshuafolkken/kit#8349: what each theme carries, one row per theme. joshuafolkken/kit#9522: the theme
// values and aliases live in `run-board-theme-names.ts`, which imports nothing; a theme is added by adding
// its name there and its row here, and a row missing or extra is a type error. joshuafolkken/kit#8917:
// a theme is drawn by the theme host alone (`run-board-theme-registry.ts`), each value the board's name
// after `josh-`; what a row still holds is the board's name and the voice its typing sounds in. A board
// in a theme draws its base in one palette, `BASE_LOOK`, which the host reads back as roles
// (`run-board-theme-roles.ts`) and paints in the theme's own colors.

// joshuafolkken/kit#8441: lines typed before the theme's line, each held for `hold_ms`, then followed by
// `gap_ms` — the opening's sound counts their letters (`run-board-theme-sound.ts`).
interface IntroLeads {
	lines: ReadonlyArray<string>
	hold_ms: number
	gap_ms: number
}

// The opening's line and the pause after each letter its sound is timed by.
interface IntroDefinition {
	line: string
	letter_ms: number
	// How long into the opening its line starts typing; from the start where none.
	from_ms?: number
	leads?: IntroLeads
}

interface ThemeDefinition {
	// The board's name the header and the no-run line draw in place of `josh-board`.
	name: string
	// The opening's sound: its line's letters, at `letter_ms` each (joshuafolkken/kit#8365).
	intro: IntroDefinition
	// The WAV a live board loops while letters type at `letter_ms`, `undefined` when it cannot be
	// written (joshuafolkken/kit#8365).
	typing: (letter_ms: number) => string | undefined
	// joshuafolkken/kit#8697: the WAV a live board plays once a line types through, `undefined` when it
	// has none or cannot be written.
	typed_end: () => string | undefined
	// joshuafolkken/kit#8917: the WAVs a themed board plays once as a NOTICE, a ROW, a PROGRESS or a part
	// starts, each laid out on that event's own time line (`run-board-sound-score.ts`).
	score: Score
}

// The look a themed board's base is drawn in: the green phosphor palette the confirmed demo's frame was
// captured in, so each color names one role — the text, the rules' dashes and headings, the idle and the
// info marks, the alert field the throughput rule ends on (`run-board-header-defcon.ts` → `level_of`, 1 the worst)
// and the spinner's glyphs.
interface BaseLook {
	paint: Paint
	rule: { dash: Paint; text: Paint }
	idle: Paint
	info: Paint
	alert: (level: number) => string | undefined
	spinner: string
}

const { SHADES } = run_board_header_trace
const { MARK_PAINTS } = run_board_theme_tones
const { THEMES, THEME_ALIASES } = run_board_theme_names

// The idle and the info marks each take a paint no other text of the base has
// (`run-board-theme-tones.ts` → `MARK_PAINTS`), so the host reads them back as roles of their own.
const BASE_LOOK: BaseLook = {
	paint: SHADES.body,
	rule: { dash: SHADES.dark, text: SHADES.mid },
	idle: MARK_PAINTS.idle,
	info: MARK_PAINTS.info,
	alert: run_board_header_trace.field_of,
	spinner: 'ｦｱｳｴｵｶｷｹｺｻ',
}

function no_sound(): undefined {
	// A theme with no typed-end sound writes no WAV.
}

const { MAGI, NIXIE } = run_board_sound_palettes_more
const { CODEC, CODEC_VARIANTS } = run_board_sound_palettes_codec
const { SKYNET, SKYNET_VOICES } = run_board_sound_palettes_skynet
const { TRACE, WOPR } = run_board_sound_palettes_film
const { FLUX } = run_board_sound_palettes_flux
const { RK800, RK800_VOICES } = run_board_sound_palettes_rk800
const { GHOST, GHOST_VOICES, ISAC, ISAC_VOICES } = run_board_sound_palettes_extra
const { OPEN: RK800_OPEN } = run_board_theme_rk800_data
const { OPEN: ISAC_OPEN } = run_board_theme_isac_data
const { ASSEMBLE: GHOST_ASSEMBLE } = run_board_theme_ghost_data
const WOPR_DATA = run_board_theme_wopr_data
const { score_of } = run_board_sound_score

// The teletype the wargames board types in.
const TELETYPE: Omit<ThemeDefinition, 'name'> = {
	intro: { line: WOPR_DATA.INTRO, letter_ms: WOPR_DATA.TELETYPE_LETTER_MS },
	typing: run_board_sound_typing.teletype_wav,
	typed_end: run_board_sound_palettes_film.wopr_typed_wav,
	score: score_of(WOPR),
}

// A work's own voices (joshuafolkken/kit#8917): its typing, its typed end and its score, the teletype's
// opening line kept.
function voiced(
	sound: { typing_wav: ThemeDefinition['typing']; typed_wav: ThemeDefinition['typed_end'] },
	palette: Palette,
): Omit<ThemeDefinition, 'name'> {
	return {
		intro: TELETYPE.intro,
		typing: sound.typing_wav,
		typed_end: sound.typed_wav,
		score: score_of(palette),
	}
}

const THEME_DEFS = {
	// The film's war-planning computer, WOPR.
	wopr: { name: 'josh-wopr', ...TELETYPE },
	// The film's opening terminal line, `Trace program: running`; a key click every two letters.
	trace: {
		name: 'josh-trace',
		intro: {
			line: 'Knock, knock, Josh.',
			letter_ms: 50,
			leads: {
				lines: ['Wake up, Josh...', 'The board has you...', 'Follow the white rabbit.'],
				hold_ms: 1100,
				gap_ms: 300,
			},
		},
		typing: run_board_sound_click.typing_wav,
		typed_end: no_sound,
		score: score_of(TRACE),
	},
	// The time machine's board: the time-circuit keypad while its opening's line types, after the
	// circuits switch on; nothing once typed through (the user's order, 2026-12-07).
	flux: {
		name: 'josh-flux',
		intro: {
			line: run_board_sound_keypad.LINE,
			letter_ms: run_board_theme_flux_data.KEYPAD_LETTER_MS,
			from_ms: run_board_sound_palettes_flux.INTRO_FROM_MS,
		},
		typing: run_board_sound_keypad.typing_wav,
		typed_end: no_sound,
		score: score_of(FLUX),
	},
	// The codec's opening types no letters and has no typed end: its whine follows the static (the
	// user, 2026-12-08). Its score and its typing play the sound variant in force
	// (`run-board-sound-codec-variant.ts`).
	codec: {
		name: 'josh-codec',
		intro: { ...TELETYPE.intro, line: '' },
		typing: run_board_sound_codec.typing_wav,
		typed_end: no_sound,
		score: score_of(CODEC, CODEC_VARIANTS),
	},
	nixie: { name: 'josh-nixie', ...voiced(run_board_sound_nixie, NIXIE) },
	skynet: { name: 'josh-skynet', ...voiced(SKYNET_VOICES, SKYNET) },
	// joshuafolkken/kit#8917: magi's opening types its own title, so its sound counts that title's letters.
	magi: {
		name: 'josh-magi',
		...voiced(
			{
				typing_wav: run_board_sound_palettes_more.magi_typing_wav,
				typed_wav: run_board_sound_palettes_more.magi_typed_wav,
			},
			MAGI,
		),
		intro: {
			line: run_board_theme_magi_data.MAGI_OPEN.title,
			letter_ms: run_board_theme_magi_data.TITLE_LETTER_MS,
		},
	},
	// Each of the three below types its own opening from the first tick, so its sound counts those letters:
	// rk800's date card, two letters a tick.
	rk800: {
		name: 'josh-rk800',
		...voiced(RK800_VOICES, RK800),
		intro: { line: RK800_OPEN.line, letter_ms: RK800_OPEN.letter_ms },
	},
	// isac's title.
	isac: {
		name: 'josh-isac',
		...voiced(ISAC_VOICES, ISAC),
		intro: { line: ISAC_OPEN.title, letter_ms: ISAC_OPEN.letter_ms },
	},
	// ghost's wave of digits, a letter a tick for as long as the wave runs.
	ghost: {
		name: 'josh-ghost',
		...voiced(GHOST_VOICES, GHOST),
		intro: { line: GHOST_ASSEMBLE.line, letter_ms: GHOST_ASSEMBLE.letter_ms },
	},
} as const satisfies Readonly<Record<Theme, ThemeDefinition>>

const run_board_theme_defs = {
	BASE_LOOK,
	THEMES,
	THEME_ALIASES,
	THEME_DEFS,
}

export { run_board_theme_defs }
export type { BaseLook, IntroDefinition, IntroLeads, ThemeDefinition }

export { type Theme } from './run-board-theme-names'
