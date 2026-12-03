// The first column of the `run:board` inspirations table in `docs/josh-commands-board.md`: the
// backtick-wrapped theme value opening a table row. It is hand-written prose, so the test below
// only compared with `THEME_DEFS` by `theme-inspirations-table.test.ts`, never generated.
const ROW_THEME = /^\|\s*`([^`]+)`\s*\|/gmu

function table_themes(markdown: string): Array<string> {
	return [...markdown.matchAll(ROW_THEME)].flatMap((match) => match.slice(1))
}

function missing_themes(
	defined: ReadonlyArray<string>,
	listed: ReadonlyArray<string>,
): Array<string> {
	return defined.filter((theme) => !listed.includes(theme))
}

const theme_inspirations_table = { table_themes, missing_themes }

export { theme_inspirations_table }
