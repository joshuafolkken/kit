import { describe, expect, it } from 'vitest'
import { run_board_theme_host_role } from './run-board-theme-host-role'
import type { ThemeColors } from './run-board-theme-host-types'

const { role_style } = run_board_theme_host_role

const PALE = '255;240;220'
const PROBE_COLORS: ThemeColors = {
	body: '255;150;30',
	rule: '140;70;0',
	ok: '120;255;150',
	red: '255;50;40',
	warn: '255;210;0',
	hi: PALE,
	type: '255;235;200',
	notice: PALE,
}

describe('run_board_theme_host_role.role_style', () => {
	it('paints a role in its color, dim or bold, and an unknown role in the body color', () => {
		expect(role_style(PROBE_COLORS, 'rule')).toBe('\u{1B}[38;2;140;70;0m')
		expect(role_style(PROBE_COLORS, 'hi:dim')).toBe('\u{1B}[38;2;255;240;220m\u{1B}[2m')
		expect(role_style(PROBE_COLORS, 'ok:bold')).toBe('\u{1B}[38;2;120;255;150m\u{1B}[1m')
		expect(role_style(PROBE_COLORS, 'nothing')).toBe('\u{1B}[38;2;255;150;30m')
	})

	it('hands back the same style for the same colors and key', () => {
		expect(role_style(PROBE_COLORS, 'warn:bold')).toBe(role_style(PROBE_COLORS, 'warn:bold'))
	})
})
