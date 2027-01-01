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

// The progress report's 3-column "undecided" table: no decision columns but the label one.
const UNDECIDED_TABLE = [
	'| 番号 | 未確定のこと | 推奨の扱いと理由 |',
	SEPARATOR,
	'| D4 Q2 | 広げるか | 広げる |',
]

describe('decision_table.missing_columns', () => {
	it('names the decision columns a table header lacks', () => {
		expect(decision_table.missing_columns(UNDECIDED_TABLE)).toEqual([
			'何の話か',
			'今の状態',
			'選択肢',
			DECISION_COLUMN,
			'選んだ場合の作業',
		])
	})

	it('names none for a header with every column, the operational one included', () => {
		const header = '| 番号 | 何の話か | 今の状態 | 選択肢 | 推奨と理由（運用） | 選んだ場合の作業 |'

		expect(decision_table.missing_columns([header, SEPARATOR, '| F1 | a |'])).toEqual([])
	})
})

describe('decision_table.row_labels', () => {
	it('reads every label of each data row leading cell, not the header', () => {
		expect(decision_table.row_labels(UNDECIDED_TABLE)).toEqual(['D4', 'Q2'])
		expect(decision_table.row_labels(DESIGN_TABLE)).toEqual(['D1'])
	})
})

describe('decision_table.labels_in', () => {
	it('reads each item label once, and no issue number', () => {
		expect(decision_table.labels_in('D4・D5: 判断。D4 は #9803')).toEqual(['D4', 'D5'])
	})

	it('reads no label in a two-letter token such as PR1 or IE11', () => {
		expect(decision_table.labels_in('PR1 を直す、IE11 は対象外、Q3 は判断待ち')).toEqual(['Q3'])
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

// joshuafolkken/kit#9954: the full decision table, rows 44 and 46, under either recommendation header.
const WORK_HEADER = '選んだ場合の作業'
const SIX_SEPARATOR = '| --- | --- | --- | --- | --- | --- |'

function work_table(recommendation_header: string): string {
	return text([
		`| 番号 | 何の話か | 今の状態 | 選択肢 | ${recommendation_header} | ${WORK_HEADER} |`,
		SIX_SEPARATOR,
		'| 44 | 遅いテスト | 未調査 | a: 調べる / b: 見送る | a — 原因が要る | a: 調査してから起票 / b: なし |',
		'| 46 | 文言 | 古い | a: 直す / b: 残す | b — 影響が小さい | 文言を直す |',
	])
}

describe('decision_table.chosen_work', () => {
	it.each([
		['the recommendation header', DECISION_COLUMN],
		['the operational header', `${DECISION_COLUMN}（運用）`],
	])(
		'resolves a recommendation answer under %s to each row’s recommended work',
		(_name, header) => {
			expect(decision_table.chosen_work(work_table(header), 'どちらも推奨で')).toEqual([
				'調査してから起票',
				'文言を直す',
			])
		},
	)

	it.each([
		['44 a', ['調査してから起票']],
		['４４ｂ で', ['なし']],
		['46 a', ['文言を直す']],
		['99 a', []],
	])('resolves the number-and-letter answer %s to that option’s work', (answer, expected) => {
		expect(decision_table.chosen_work(work_table(DECISION_COLUMN), answer)).toEqual(expected)
	})

	it('resolves nothing without a decision table or a chosen option', () => {
		expect(decision_table.chosen_work(text(DESIGN_TABLE), '推奨で')).toEqual([])
		expect(decision_table.chosen_work('結論。', '44 a')).toEqual([])
		expect(decision_table.chosen_work(work_table(DECISION_COLUMN), 'ありがとう')).toEqual([])
	})
})

describe('decision_table.chosen_work — answers that must not pick another row', () => {
	it('keeps a lettered row apart from another letter or the bare number', () => {
		const lettered = work_table(DECISION_COLUMN).replace('| 44 |', '| **D1** |')

		expect(decision_table.chosen_work(lettered, 'd1 a')).toEqual(['調査してから起票'])
		expect(decision_table.chosen_work(lettered, 'F1 a')).toEqual([])
		expect(decision_table.chosen_work(lettered, '1 a')).toEqual([])
	})

	it('takes the recommendation only when the answer names no option and does not decline it', () => {
		const table = work_table(DECISION_COLUMN)

		expect(decision_table.chosen_work(table, '推奨じゃなく 44 b で')).toEqual(['なし'])
		expect(decision_table.chosen_work(table, '推奨以外で')).toEqual([])
		expect(decision_table.chosen_work(table, '推奨ではなく')).toEqual([])
		expect(decision_table.chosen_work(table, '推奨の理由を教えて')).toEqual([])
		expect(decision_table.chosen_work(table, '推奨通りに')).toEqual([
			'調査してから起票',
			'文言を直す',
		])
	})

	it('takes the Japanese word for recommended as the recommendation, and not when asked about', () => {
		const table = work_table(DECISION_COLUMN)

		expect(decision_table.chosen_work(table, '全ておすすめで')).toEqual([
			'調査してから起票',
			'文言を直す',
		])
		expect(decision_table.chosen_work(table, 'おすすめで')).toEqual([
			'調査してから起票',
			'文言を直す',
		])
		expect(decision_table.chosen_work(table, 'おすすめの理由を教えて')).toEqual([])
	})
})

// joshuafolkken/kit#10026: a work cell splits at each option head, never at a separator inside an
// option's work, and a `(a) … (b) …` cell splits per option as well.
function marked_table(work: string, recommended = 'a'): string {
	return text([
		`| 番号 | ${DECISION_COLUMN} | ${WORK_HEADER} |`,
		'| --- | --- | --- |',
		`| 35 | ${recommended} | ${work} |`,
	])
}

describe('decision_table — a recommendation leading with a parenthesized option', () => {
	it.each([
		['(a)。速い', '直す'],
		['（b）原因が要る', '調べる'],
		['**(b)** 原因が要る', '調べる'],
		['b — 原因が要る', '調べる'],
		['(a, b) どちらも', undefined],
		['(api) を直す', undefined],
	])('reads the work of %s as %s', (recommended, work) => {
		const table = marked_table('a: 直す / b: 調べる', recommended)

		expect(decision_table.chosen_work(table, '推奨で')[0]).toBe(work)
	})
})

const PATH_CELL = 'a: `scripts/rules/x.ts` を直す。起票: あり / b: 見送る。起票: なし'
const PAREN_CELL = '(a) 起票する。起票: あり (b) 見送る'

describe('decision_table — option heads in a work cell', () => {
	it('keeps an option whole across a slash inside its work', () => {
		expect(decision_table.unmarked_rows(marked_table(PATH_CELL))).toEqual([])
		expect(decision_table.chosen_work(marked_table(PATH_CELL), '35 a')).toEqual([
			'scripts/rules/x.ts を直す。起票: あり',
		])
	})

	it('reads each option of a parenthesized cell on its own part', () => {
		expect(decision_table.unmarked_rows(marked_table(PAREN_CELL))).toEqual(['35'])
		expect(decision_table.chosen_work(marked_table(PAREN_CELL), '35 b')).toEqual(['見送る'])
	})

	it.each([
		['a sentence end', 'a: 見送る。起票: なし。b: Issue を起票する。起票: あり'],
		['a line break', 'a: 見送る。起票: なし<br>b: Issue を起票する。起票: あり'],
	])('splits at a head after %s', (_name, cell) => {
		expect(decision_table.chosen_work(marked_table(cell), '35 a')).toEqual([
			expect.not.stringContaining('起票: あり'),
		])
	})

	it('reads no head inside a call or a URL', () => {
		const cell = 'run(x) と https://example.com を直す。起票: あり'

		expect(decision_table.chosen_work(marked_table(cell), '35 a')).toEqual([cell])
	})
})
