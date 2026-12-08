import { issue_cite } from '#scripts/issue/issue-cite'
import { run_board_theme_host_grid } from '#scripts/run/board/theme/host/run-board-theme-host-grid'
import { run_board_theme_host_hash } from '#scripts/run/board/theme/host/run-board-theme-host-hash'
import { run_board_theme_draw } from '#scripts/run/board/theme/run-board-theme-draw'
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
