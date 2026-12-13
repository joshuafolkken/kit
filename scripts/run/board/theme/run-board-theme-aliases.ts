import { run_board_theme_names, type Theme } from './run-board-theme-names'

// joshuafolkken/kit#8917 (Issue 4-2): the `--theme` display names and aliases as the pages say them,
// read off `THEME_INPUTS` so neither the `run:board` usage (`josh-commands-progress.ts`) nor the pages that copy
// it drift from the values the board reads (`run-board-theme-aliases.test.ts`). joshuafolkken/kit#9522:
// read from the names table, which imports nothing, so every `josh` command's map loads no theme data.

const { THEMES, THEME_INPUTS } = run_board_theme_names

function code(text: string): string {
	return `\`${text}\``
}

// A value's display name and aliases: `` `bttf` and `backtothefuture` (flux) ``; none for a value with
// none.
function aliases_of(theme: Theme): string {
	const names = [...THEME_INPUTS]
		.filter(([, value]) => value === theme)
		.map(([alias]) => code(alias))

	return names.length === 0 ? '' : `${names.join(' and ')} (${theme})`
}

// Every value's aliases, in the values' order.
function alias_text(): string {
	return THEMES.map((theme) => aliases_of(theme))
		.filter((text) => text !== '')
		.join(', ')
}

// Every value in code: `` `wopr`, `trace`, … ``.
function value_text(): string {
	return THEMES.map((theme) => code(theme)).join(', ')
}

const run_board_theme_aliases = { alias_text, value_text }

export { run_board_theme_aliases }
