import { run_board_theme_style_memo } from '#scripts/run/board/theme/run-board-theme-style-memo'
import { run_board_theme_host_grid } from './run-board-theme-host-grid'
import type { ThemeColors } from './run-board-theme-host-types'

// A theme color role's SGR, apart from the frame (`run-board-theme-host-frame.ts`) so the add-on API
// carries it without the frame's spinner, whose labels import node built-ins.

const { BOLD, DIM, fg } = run_board_theme_host_grid
const { kept } = run_board_theme_style_memo
const roles_of = run_board_theme_style_memo.owned_of<string>()

// A role key is a role and at most one attribute ('body', 'rule:dim').
const KEY_PARTS = 2

function color_of(colors: ThemeColors, role: string): string {
	const named: Readonly<Partial<Record<string, string>>> = colors

	return named[role] ?? colors.body
}

// A role key's SGR: the theme's color for the role (its body color for an unknown one), dim or bold.
function role_style_of(colors: ThemeColors, key: string): string {
	const [role = '', attribute] = key.split(':', KEY_PARTS)
	const color = fg(color_of(colors, role))

	if (attribute === 'dim') return `${color}${DIM}`

	return attribute === 'bold' ? `${color}${BOLD}` : color
}

// `role_style_of`, worked out once per theme's colors and key (`run-board-theme-style-memo.ts`).
function role_style(colors: ThemeColors, key: string): string {
	return kept(roles_of(colors), key, () => role_style_of(colors, key))
}

const run_board_theme_host_role = { role_style }

export { run_board_theme_host_role }
