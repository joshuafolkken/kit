// The ghost add-on's names (`ThemeAddonNames`): no import, so the names table reads them without
// loading the theme.
const NAMES = { value: 'ghost', aliases: ['gits', 'shell'] } as const

const run_board_theme_ghost_names = { NAMES }

export { run_board_theme_ghost_names }
