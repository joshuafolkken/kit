import { describe, expect, it } from 'vitest'
import { run_board_theme_addon_fixture } from './addon/run-board-theme-addon-fixture'
import { run_board_theme_addon_check } from './run-board-theme-addon-check'
import { run_board_theme_names } from './run-board-theme-names'

// What an installed add-on package exports, checked before kit draws it: the reason a misfit is skipped.

const { checked } = run_board_theme_addon_check
const { ADDON } = run_board_theme_addon_fixture
const { value: VALUE } = ADDON
const { KIT_NAMES } = run_board_theme_names

// `ADDON` with the display name `display`.
function displayed(display: string): typeof ADDON {
	return { ...ADDON, def: { ...ADDON.def, display } }
}

describe('run_board_theme_addon_check.checked', () => {
	it('keeps an add-on that fits the contract and its package’s value', () => {
		expect(checked(ADDON, VALUE, KIT_NAMES)).toStrictEqual({ addon: ADDON })
	})

	it.each([undefined, 'ADDON', 7])('skips an export of %s as no ADDON', (exported) => {
		expect(checked(exported, VALUE, KIT_NAMES)).toStrictEqual({ reason: 'it exports no ADDON' })
	})

	it('skips an api this kit does not read', () => {
		expect(checked({ ...ADDON, api: 2 }, VALUE, KIT_NAMES)).toStrictEqual({
			reason: 'api 2 is not supported (this kit reads api 1)',
		})
	})

	it('skips an ADDON off the contract, naming where', () => {
		expect(checked({ ...ADDON, factory: 'draw' }, VALUE, KIT_NAMES)).toStrictEqual({
			reason: 'its ADDON does not fit the add-on contract (ADDON.factory: Invalid input)',
		})
	})

	it('skips an ADDON whose value is not its package’s', () => {
		expect(checked(ADDON, 'phantom', KIT_NAMES)).toStrictEqual({
			reason: `its value "${VALUE}" is not "phantom", the name its package gives`,
		})
	})
})

// The display name an add-on registers: kept where no other theme holds it, refused where one does.
describe('run_board_theme_addon_check.checked display name', () => {
	it('keeps a display name no other theme holds, or the add-on’s own value', () => {
		expect(checked(displayed('shown'), VALUE, KIT_NAMES)).toStrictEqual({
			addon: displayed('shown'),
		})
		expect(checked(displayed(VALUE), VALUE, new Map([[VALUE, VALUE]]))).toHaveProperty('addon')
	})

	it.each([
		['wopr', 'wopr'],
		['snake', 'codec'],
		['mgs', 'codec'],
	])('refuses the display name %s, which names %s', (display, owner) => {
		expect(checked(displayed(display), VALUE, KIT_NAMES)).toStrictEqual({
			reason: `its display name "${display}" names ${owner}`,
		})
	})

	it('refuses a display name another add-on’s value holds', () => {
		expect(checked(displayed('ghost'), VALUE, new Map([['ghost', 'ghost']]))).toStrictEqual({
			reason: 'its display name "ghost" names ghost',
		})
	})

	// josh-theme-ghost 0.1.1 still names its board in `def.name`: ignored, not refused.
	it('keeps an add-on that still sets the deprecated board name', () => {
		const legacy = { ...ADDON, def: { ...ADDON.def, name: 'josh-legacy' } }

		expect(checked(legacy, VALUE, KIT_NAMES)).toStrictEqual({ addon: legacy })
	})
})
