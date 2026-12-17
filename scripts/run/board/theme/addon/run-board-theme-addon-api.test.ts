import { issue_cite } from '#scripts/issue/issue-cite'
import { run_board_sound_shape } from '#scripts/run/board/sound/run-board-sound-shape'
import { run_board_theme_host_flash } from '#scripts/run/board/theme/host/run-board-theme-host-flash'
import { run_board_theme_host_fonts } from '#scripts/run/board/theme/host/run-board-theme-host-fonts'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_host_role } from '#scripts/run/board/theme/host/run-board-theme-host-role'
import { run_board_theme_host_sample } from '#scripts/run/board/theme/host/run-board-theme-host-sample'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
import { run_board_theme_rules } from '#scripts/run/board/theme/run-board-theme-rules'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
	run_board_theme_addon_api,
	type ThemeAddon,
	type ThemeAddonDefinition,
	type ThemeAddonSound,
	type ThemeFactory,
} from './run-board-theme-addon-api'

// The add-on API entry: kit's own stateless helpers under one name, and the add-on contract as data.

describe('run_board_theme_addon_api', () => {
	it('hands out kit’s own helpers, not copies', () => {
		expect(run_board_theme_addon_api.pick).toBe(run_board_theme_host_grid.pick)
		expect(run_board_theme_addon_api.hash).toBe(run_board_theme_host_hash.hash)
		expect(run_board_theme_addon_api.put_in).toBe(run_board_theme_draw.put_in)
		expect(run_board_theme_addon_api.plain_for).toBe(issue_cite.plain_for)
	})

	it('holds only functions and constants, the blank cell its one structured constant', () => {
		const structured = Object.values(run_board_theme_addon_api).filter(
			(value) => !['function', 'string', 'number'].includes(typeof value),
		)

		expect(structured).toStrictEqual([run_board_theme_draw.BLANK])
	})

	it('types an add-on as data and a factory', () => {
		expectTypeOf<ThemeAddon['def']>().toEqualTypeOf<ThemeAddonDefinition>()
		expectTypeOf<ThemeAddonDefinition['sound']>().toEqualTypeOf<ThemeAddonSound>()
		expectTypeOf<ThemeAddon['factory']>().toEqualTypeOf<ThemeFactory>()
		expectTypeOf<ThemeAddon['api']>().toEqualTypeOf<1>()
	})
})

describe('run_board_theme_addon_api for isac', () => {
	it('hands out the helpers the isac add-on draws with (joshuafolkken/kit#9653)', () => {
		expect(run_board_theme_addon_api).toMatchObject({
			ESC: run_board_theme_host_grid.ESC,
			put: run_board_theme_host_grid.put,
			trace_on: run_board_theme_host_flash.trace_on,
			role_style: run_board_theme_host_role.role_style,
			PEAK_TICKS: run_board_theme_host_state.PEAK_TICKS,
			read_time: run_board_theme_host_state.read_time,
			blank_unless: run_board_theme_draw.blank_unless,
			ring_reach: run_board_theme_draw.ring_reach,
			screen_pane: run_board_theme_draw.screen_pane,
		})
	})
})

describe('run_board_theme_addon_api for magi', () => {
	it('hands out the helpers the magi add-on draws with (joshuafolkken/kit#9651)', () => {
		expect(run_board_theme_addon_api).toMatchObject({
			block: run_board_theme_host_grid.block,
			centered: run_board_theme_host_grid.centered,
			dimmed: run_board_theme_host_grid.dimmed,
			is_rule: run_board_theme_host_grid.is_rule,
			level_x: run_board_theme_host_grid.level_x,
			repeated: run_board_theme_host_grid.repeated,
			banner: run_board_theme_host_fonts.banner,
			big_number: run_board_theme_host_fonts.big_number,
			big_width: run_board_theme_host_fonts.big_width,
			LETTER_MS: run_board_theme_host_state.LETTER_MS,
			NOTICE_END: run_board_theme_host_state.NOTICE_END,
			TRACE_END: run_board_theme_host_state.TRACE_END,
			letters_at: run_board_theme_host_state.letters_at,
			step_after: run_board_theme_host_state.step_after,
			typing_ticks: run_board_theme_host_state.typing_ticks,
			retitled_lead: run_board_theme_rules.retitled_lead,
			NOTICE_ISSUE: run_board_theme_host_sample.NOTICE_ISSUE,
		})
	})
})

describe('run_board_theme_addon_api for nixie', () => {
	it('hands out the helpers the nixie add-on draws and sounds with (joshuafolkken/kit#9649)', () => {
		expect(run_board_theme_addon_api).toMatchObject({
			tear: run_board_theme_host_grid.tear,
			big_digit: run_board_theme_host_fonts.big_digit,
			TRACE_EVERY: run_board_theme_host_state.TRACE_EVERY,
			TRACE_ON: run_board_theme_host_state.TRACE_ON,
			finished: run_board_theme_host_state.finished,
			NOTICE_TEXT: run_board_theme_host_sample.NOTICE_TEXT,
			SAMPLE_RATE: run_board_sound_shape.SAMPLE_RATE,
			joined: run_board_sound_shape.joined,
			mixed_samples: run_board_sound_shape.mixed,
			noise: run_board_sound_shape.noise,
			tone: run_board_sound_shape.tone,
		})
	})
})
