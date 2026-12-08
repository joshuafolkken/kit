import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_addon_check } from './run-board-theme-addon-check'

// What an installed add-on package exports, checked before kit draws it: the reason a misfit is skipped.

const { checked } = run_board_theme_addon_check
const { ADDON } = run_board_theme_addon_fixture
const { value: VALUE } = ADDON

describe('run_board_theme_addon_check.checked', () => {
	it('keeps an add-on that fits the contract and its package’s value', () => {
		expect(checked(ADDON, VALUE)).toStrictEqual({ addon: ADDON })
	})

	it.each([undefined, 'ADDON', 7])('skips an export of %s as no ADDON', (exported) => {
		expect(checked(exported, VALUE)).toStrictEqual({ reason: 'it exports no ADDON' })
	})

	it('skips an api this kit does not read', () => {
		expect(checked({ ...ADDON, api: 2 }, VALUE)).toStrictEqual({
			reason: 'api 2 is not supported (this kit reads api 1)',
		})
	})

	it('skips an ADDON off the contract, naming where', () => {
		expect(checked({ ...ADDON, factory: 'draw' }, VALUE)).toStrictEqual({
			reason: 'its ADDON does not fit the add-on contract (ADDON.factory: Invalid input)',
		})
	})

	it('skips an ADDON whose value is not its package’s', () => {
		expect(checked(ADDON, 'phantom')).toStrictEqual({
			reason: `its value "${VALUE}" is not "phantom", the name its package gives`,
		})
	})
})
