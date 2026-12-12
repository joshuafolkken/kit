import { readFileSync } from 'node:fs'
import { package_file } from '#scripts/claude/skill-fixture'
import { run_board_theme_defs } from '#scripts/run/board/theme/run-board-theme-defs'
import { describe, expect, it } from 'vitest'
import { theme_inspirations_table } from './theme-inspirations-table'

const { table_themes, missing_themes } = theme_inspirations_table

const TABLE = '| Theme | Work |\n| --- | --- |\n| `wopr` | WarGames |\n| `trace` | The Matrix |\n'

describe('table_themes', () => {
	it('reads the backtick-wrapped first column of each row', () => {
		expect(table_themes(TABLE)).toStrictEqual(['wopr', 'trace'])
	})

	it('ignores prose and inline code outside a table row', () => {
		expect(table_themes('Use `--theme wopr` here.\n- `flux` is listed')).toStrictEqual([])
	})
})

describe('missing_themes', () => {
	it('names a defined theme the table lacks', () => {
		expect(missing_themes(['wopr', 'trace', 'fresh'], ['wopr', 'trace'])).toStrictEqual(['fresh'])
	})

	it('names a table row the definitions lack', () => {
		expect(missing_themes(['wopr', 'retired'], ['wopr'])).toStrictEqual(['retired'])
		expect(missing_themes(['wopr'], ['wopr', 'orphan'])).toStrictEqual([])
	})
})

describe('run:board inspirations table', () => {
	const listed = table_themes(readFileSync(package_file('docs/josh-commands-board.md'), 'utf8'))
	const defined: ReadonlyArray<string> = run_board_theme_defs.THEMES

	it('lists every theme in THEME_DEFS', () => {
		expect(missing_themes(defined, listed)).toStrictEqual([])
	})

	it('has no row for a theme THEME_DEFS lacks', () => {
		expect(missing_themes(listed, defined)).toStrictEqual([])
	})
})
