import { issue_cite } from '#scripts/issue/issue-cite'
import type { Palette } from '#scripts/run/board/sound/run-board-sound-score'
import { run_board_sound_shape } from '#scripts/run/board/sound/run-board-sound-shape'
import { run_board_sound_voice, type Sound } from '#scripts/run/board/sound/run-board-sound-voice'
import type {
	IntroDefinition,
	ThemeAddonNames,
} from '#scripts/run/board/theme/host/run-board-theme-host-addon'
import { run_board_theme_host_flash } from '#scripts/run/board/theme/host/run-board-theme-host-flash'
import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_parts } from '#scripts/run/board/theme/host/run-board-theme-host-parts'
import { run_board_theme_host_role } from '#scripts/run/board/theme/host/run-board-theme-host-role'
import { run_board_theme_host_sample } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import type { ThemeFactory } from '#scripts/run/board/theme/host/run-board-theme-host-types'
import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rules } from '#scripts/run/board/theme/run-board-theme-rules'

// The one public entry a theme add-on imports kit by (API v1 candidate): the add-on contract's types and
// the stateless helpers a theme draws and sounds with — each a constant, or a function whose result depends
// only on its arguments and which holds no observable state (some keep an internal bounded cache). Only what a shipped add-on uses is here; a helper joins when an add-on needs it.

// An add-on's sound, as data: its palette, and the sounds a letter and a line's end type with. Kit
// writes their WAVs (`run-board-theme-addons.ts`); the add-on writes nothing.
interface ThemeAddonSound {
	palette: Palette
	letter: Sound
	end: Sound
}

// An add-on's row of the theme definitions, as data: its display name, the opening's line and its sound.
// The development name is the value its package name gives (`josh-theme-<value>`); `display`, where
// given, is the name the menu and the board's header (`josh-<display>`) show and `--theme` also reads,
// else they show the value (`run-board-theme-display.ts`).
interface ThemeAddonDefinition {
	display?: string
	// Deprecated and ignored: kit names the board `josh-<display>` itself.
	name?: string
	intro: IntroDefinition
	sound: ThemeAddonSound
}

// A theme add-on: the one value a theme ships — its names, its row as data and the factory the theme
// host draws it by. Loading it has no side effect. `api` is the version of this contract it is written
// against.
interface ThemeAddon<Value extends string = string> extends ThemeAddonNames<Value> {
	api: 1
	def: ThemeAddonDefinition
	factory: ThemeFactory
}

const {
	BOLD,
	ESC,
	bg,
	block,
	cell_at,
	cells_bar,
	centered,
	code_points,
	digit,
	dimmed,
	fg,
	is_rule,
	level_x,
	mixed,
	pick,
	put,
	put_level,
	repeated,
	restyle,
	set_cell,
	tear,
} = run_board_theme_host_grid
const {
	BLANK,
	PAIR,
	area_pane,
	blank_unless,
	clear_pane,
	data_pane,
	glint_next,
	is_drawn,
	line_points,
	panel_box,
	panel_pane,
	put_in,
	ring_point,
	ring_reach,
	rule_glint,
	screen_pane,
	share_of,
	typed_share,
} = run_board_theme_draw
const {
	LETTER_MS,
	LINGER,
	NOTICE_END,
	PEAK_TICKS,
	TRACE_END,
	TRACE_EVERY,
	TRACE_ON,
	active,
	finished,
	letters_at,
	read_time,
	step_after,
	ticks_of,
	typing_ticks,
} = run_board_theme_host_state
const { banner, big_digit, big_number, big_width } = run_board_theme_host_fonts
const { beep, hiss, one, rest } = run_board_sound_voice
const { SAMPLE_RATE, joined, noise, tone } = run_board_sound_shape

const run_board_theme_addon_api = {
	// The grid: cells, styles and colors.
	BOLD,
	ESC,
	bg,
	block,
	cell_at,
	cells_bar,
	centered,
	code_points,
	digit,
	dimmed,
	fg,
	is_rule,
	level_x,
	mixed,
	pick,
	put,
	put_level,
	repeated,
	restyle,
	set_cell,
	tear,
	// Banner letters and big digits.
	banner,
	big_digit,
	big_number,
	big_width,
	// A theme color role's style. Pass `colors` as an immutable value: the cache keys on its identity.
	role_style: run_board_theme_host_role.role_style,
	// Panes, rings, glints and shares drawn without a demo.
	BLANK,
	PAIR,
	area_pane,
	blank_unless,
	clear_pane,
	data_pane,
	glint_next,
	is_drawn,
	line_points,
	panel_box,
	panel_pane,
	put_in,
	ring_point,
	ring_reach,
	rule_glint,
	screen_pane,
	share_of,
	typed_share,
	// A rule retitled over a cleared area: its lead put back, the label's column returned.
	retitled_lead: run_board_theme_rules.retitled_lead,
	// The state's channels and the NOTICE's trace and flash.
	LINGER,
	NOTICE_END,
	PEAK_TICKS,
	TRACE_END,
	TRACE_EVERY,
	TRACE_ON,
	active,
	finished,
	read_time,
	ticks_of,
	// The typing clock: a letter's ms, the letters typed by a time, the ticks a text takes to type.
	LETTER_MS,
	letters_at,
	step_after,
	typing_ticks,
	notice_trace: run_board_theme_host_flash.notice_trace,
	peak_flash: run_board_theme_host_flash.peak_flash,
	trace_on: run_board_theme_host_flash.trace_on,
	eased: run_board_theme_host_parts.eased,
	hash: run_board_theme_host_hash.hash,
	// An issue number as the terminal shows it, and the demo NOTICE's issue and text.
	plain_for: issue_cite.plain_for,
	NOTICE_ISSUE: run_board_theme_host_sample.NOTICE_ISSUE,
	NOTICE_TEXT: run_board_theme_host_sample.NOTICE_TEXT,
	// A palette's sounds, as data.
	beep,
	hiss,
	rest,
	one,
	// The samples a sound's `{ samples }` segment computes: tones and noise, joined one after another or
	// mixed by a weight (`mixed_samples`; the grid's `mixed` mixes styles), at `SAMPLE_RATE` a second.
	SAMPLE_RATE,
	joined,
	mixed_samples: run_board_sound_shape.mixed,
	noise,
	tone,
}

export { run_board_theme_addon_api }
export type { ThemeAddon, ThemeAddonDefinition, ThemeAddonSound }

export type { Palette } from '#scripts/run/board/sound/run-board-sound-score'
export type { Samples } from '#scripts/run/board/sound/run-board-sound-shape'
export type { Sound } from '#scripts/run/board/sound/run-board-sound-voice'
export type {
	IntroDefinition,
	IntroLeads,
	Score,
	ThemeAddonNames,
	ThemeDefinition,
} from '#scripts/run/board/theme/host/run-board-theme-host-addon'
export type {
	Cell,
	Channel,
	EventKey,
	Grid,
	Point,
	ThemeApi,
	ThemeColors,
	ThemeFactory,
	ThemeLayout,
	ThemeModule,
	ThemePart,
	ThemeState,
} from '#scripts/run/board/theme/host/run-board-theme-host-types'
export type { Pane, ThemeDraw } from '#scripts/run/board/theme/run-board-theme-draw'
