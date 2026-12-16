import { describe, expect, it } from 'vitest'
import { decision_table } from './decision-table'

const { DECISION_COLUMN } = decision_table
const SEPARATOR = '| --- | --- |'
const DESIGN_TABLE = [`| 番号 | ${DECISION_COLUMN} |`, SEPARATOR, '| **D1** | A: 速い |']
const OPERATIONAL_TABLE = [`| 番号 | ${DECISION_COLUMN}（運用） |`, SEPARATOR, '| 1 | 実行 |']
const OTHER_TABLE = ['| 番号 | 推奨対応 |', SEPARATOR, '| 1 | 起票 |']

function text(...tables: ReadonlyArray<ReadonlyArray<string>>): string {
	return ['結論。', '', ...tables.flatMap((table) => [...table, ''])].join('\n')
}

describe('decision_table.tables_of', () => {
	it('cuts a text into its runs of table lines', () => {
		const tables = decision_table.tables_of(text(DESIGN_TABLE, OTHER_TABLE))

		expect(tables.filter((table) => table.length > 0)).toEqual([DESIGN_TABLE, OTHER_TABLE])
	})
})

describe('decision_table.column_pairs', () => {
	it('pairs each data row label, its markup dropped, with the named column cell', () => {
		expect(decision_table.column_pairs(DESIGN_TABLE, DECISION_COLUMN)).toEqual([['D1', 'A: 速い']])
	})

	it('has no pairs when no header names the column', () => {
		expect(decision_table.column_pairs(OTHER_TABLE, DECISION_COLUMN)).toEqual([])
	})
})

describe('decision_table.has_column_table', () => {
	it.each([
		['the recommendation column', DESIGN_TABLE],
		['the operational column', OPERATIONAL_TABLE],
	])('finds a table whose header has %s', (_name, table) => {
		expect(decision_table.has_column_table(text(OTHER_TABLE, table), DECISION_COLUMN)).toBe(true)
	})

	it('finds none in a text with only another column, or no table', () => {
		expect(decision_table.has_column_table(text(OTHER_TABLE), DECISION_COLUMN)).toBe(false)
		expect(decision_table.has_column_table('結論。', DECISION_COLUMN)).toBe(false)
	})
})
