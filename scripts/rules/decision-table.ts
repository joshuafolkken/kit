// The decision table a reply lays out a decision asked of the person in — a Markdown table whose header
// names the recommendation column (`DECISION_COLUMN`). Read by `reply-close.ts` (a close listing a
// decision needs one) and `design-consultation.ts` (a design decision needs the unit); here so neither
// imports the other for it.

const DECISION_COLUMN = '推奨と理由'
// The columns of the table a decision asked of the person is laid out in (`principles.md` →
// "concise-reply"); the operational header (its suffixed form) names `DECISION_COLUMN` too.
const DECISION_COLUMNS = [
	'番号',
	'何の話か',
	'今の状態',
	'選択肢',
	DECISION_COLUMN,
	'選んだ場合の作業',
] as const
// An item label (`D1`, `F12`, `Q3`) — the short handle a decision is asked and answered under. One
// letter only, so a token such as `PR1` or `IE11` is no label.
const LABEL_PATTERN = /\b[A-Z]\d{1,3}\b/gu
const TABLE_CELL = '|'
const TABLE_BREAK = '\0'
// A table row, read for the cells of a decision table (`column_pairs`).
const TABLE_ROW_PATTERN = /^\s*\|/u
// The row under a table's header (`| --- | :-: |`); the row above it is the header, not a decision.
const TABLE_SEPARATOR_PATTERN = /^\s*\|[\s:|-]+$/u
// Emphasis and code markup around a label cell (`**D1**`, `` `D1` ``), dropped before it is compared.
const LABEL_MARKUP_PATTERN = /[*_`]/gu

function is_table_line(line: string): boolean {
	return line.trimStart().startsWith(TABLE_CELL)
}

// Each run of consecutive table lines in a text.
function tables_of(text: string): Array<Array<string>> {
	return text
		.split('\n')
		.map((line) => (is_table_line(line) ? line : TABLE_BREAK))
		.join('\n')
		.split(TABLE_BREAK)
		.map((table) => table.split('\n').filter((line) => is_table_line(line)))
}

function is_separator(line: string | undefined): boolean {
	return line !== undefined && TABLE_SEPARATOR_PATTERN.test(line)
}

function is_data_row(line: string, next: string | undefined): boolean {
	return TABLE_ROW_PATTERN.test(line) && !is_separator(line) && !is_separator(next)
}

// A table row's cells, the leading one first, each without its markup and padding.
function row_cells(line: string): Array<string> {
	return line
		.split(TABLE_CELL)
		.slice(1)
		.map((cell) => cell.replaceAll(LABEL_MARKUP_PATTERN, '').trim())
}

// The data rows' cells — a data row is a table row that is neither a header nor its separator.
function data_cells(lines: Array<string>): Array<Array<string>> {
	return lines
		.filter((line, index) => is_data_row(line, lines[index + 1]))
		.map((line) => row_cells(line))
}

// A header cell names a column when it holds the column's name, a suffixed header (`<column> (effect,
// risk)`, the operational column) included. The one match for both finding a decision
// table and reading its column.
function names_column(cell: string, column: string): boolean {
	return cell.includes(column)
}

// Where the header names the column in a table's cells; -1 when no header names it.
function column_index(lines: Array<string>, column: string): number {
	const header = lines.find((_line, index) => is_separator(lines[index + 1]))

	return row_cells(header ?? '').findIndex((cell) => names_column(cell, column))
}

// Each data row's label with its cell in the column the header names; none when no header names it.
function column_pairs(lines: Array<string>, column: string): Array<[string, string]> {
	const at = column_index(lines, column)
	if (at === -1) return []

	return data_cells(lines).map((cells) => [cells[0] ?? '', cells[at] ?? ''])
}

// A table of the text whose header names the column.
function has_column_table(text: string, column: string): boolean {
	return tables_of(text).some((table) => column_index(table, column) !== -1)
}

// The item labels a text names, each once.
function labels_in(text: string): ReadonlyArray<string> {
	return [...new Set(text.match(LABEL_PATTERN))]
}

// The decision columns a table's header does not name.
function missing_columns(lines: Array<string>): ReadonlyArray<string> {
	return DECISION_COLUMNS.filter((column) => column_index(lines, column) === -1)
}

// The labels the data rows of a table carry in their leading cell (`D1`, `F1 Q5`).
function row_labels(lines: Array<string>): ReadonlyArray<string> {
	return data_cells(lines).flatMap((cells) => labels_in(cells[0] ?? ''))
}

// joshuafolkken/kit#9954: the person answers a decision table with a row number and an option letter
// (`46 a`, `D1 a`) or with the recommendation (`RECOMMENDED_ANSWER`); the answer picks each row's work
// cell. The row keeps its letter prefix, so `F1 a` never picks `D1`.
const WORK_COLUMN = '選んだ場合の作業'
const NUMBER_OPTION_PATTERN = /(?<![a-z\d])(?<row>[a-z]?\d+) ?(?<option>[a-z])(?![a-z])/giu
// The recommendation word in an answer's form only ("go with the recommendation", "as recommended",
// or the word alone) — never one that declines it or asks about it ("why the recommendation").
const RECOMMENDED_ANSWER =
	/(?:推奨|おすすめ)(?:通り|どおり|案?で(?![はな])|に(?:する|して|従)|[。!！]?$)/u
// The option a recommendation cell leads with (`a — reason`, `(a) reason`); a paren counts only around
// the one letter, so `(a, b)` names no option.
const LEADING_OPTION_PATTERN = /^(?:[(（](?=[a-z][)）]))?(?<option>[a-z])(?![a-z])/iu
// A work cell that lists each option's work (`a: investigate / b: none`, `(a) investigate (b) none`)
// splits at each option head, so a separator inside an option's work (a path's slash) keeps its part
// whole (joshuafolkken/kit#10026). A head follows anything but a latin letter, a digit or an opening
// paren, so a head after `。` or `<br>` still splits, while `https:` or `fn(x)` is no head.
const OPTION_HEAD_PATTERN = /(?<![a-z\d(（])[(（]?(?<option>[a-z]) ?[:：)）]/giu
const TRAILING_SEPARATOR_PATTERN = /[/／;；]$/u
const ROW_PATTERN = /[a-z]?\d+/iu

type ChosenOption = Readonly<{ row: string; option: string }>
type OptionPart = Readonly<{ option: string; work: string }>
type DecisionRow = Readonly<{ row: string; recommended: string; work: string }>

// A named group of a match; empty when there is no match or the group did not take part.
function group_of(match: ReturnType<RegExp['exec']> | undefined, name: string): string {
	return match?.groups?.[name] ?? ''
}

function option_of(match: ReturnType<RegExp['exec']> | undefined): string {
	return group_of(match, 'option').toLowerCase()
}

function leading_option(cell: string): string {
	return option_of(LEADING_OPTION_PATTERN.exec(cell))
}

function decision_row(label: string, recommendation: string, work: string): DecisionRow {
	const row = (ROW_PATTERN.exec(label)?.[0] ?? label).toUpperCase()

	return { row, recommended: leading_option(recommendation), work }
}

// The rows of a table whose header names both the recommendation and the work column.
function table_rows(table: Array<string>): ReadonlyArray<DecisionRow> {
	const work = new Map(column_pairs(table, WORK_COLUMN))

	return column_pairs(table, DECISION_COLUMN)
		.filter(([label]) => work.has(label))
		.map(([label, cell]) => decision_row(label, cell, work.get(label) ?? ''))
}

// The options an answer picks: each `<number> <letter>`, or, when it names none, every row's
// recommendation on `RECOMMENDED_ANSWER`.
function chosen_options(
	rows: ReadonlyArray<DecisionRow>,
	answer: string,
): ReadonlyArray<ChosenOption> {
	const named = [...answer.matchAll(NUMBER_OPTION_PATTERN)].map((match) => ({
		row: group_of(match, 'row').toUpperCase(),
		option: option_of(match),
	}))
	if (named.length > 0 || !RECOMMENDED_ANSWER.test(answer)) return named

	return rows.map((row) => ({ row: row.row, option: row.recommended }))
}

// Each option's part of a work cell, from its head to the next; none when the cell lists no option.
function option_parts(work: string): ReadonlyArray<OptionPart> {
	const heads = [...work.matchAll(OPTION_HEAD_PATTERN)]

	return heads.map((head, index) => ({
		option: option_of(head),
		work: work
			.slice(head.index + head[0].length, heads[index + 1]?.index ?? work.length)
			.trim()
			.replace(TRAILING_SEPARATOR_PATTERN, '')
			.trim(),
	}))
}

// The option's part of a work cell, or the whole cell when the cell does not list work per option.
function option_work(work: string, option: string): string {
	const parts = option_parts(work)
	if (parts.length === 0) return work

	return parts.find((part) => part.option === option)?.work ?? ''
}

// joshuafolkken/kit#10004: each option's work carries a fixed filing mark — the yes mark files on an
// answer picking it, the no mark does not (`report-format.md`). The cell is NFKC-normalized first, so a
// full-width colon still reads as the mark.
const FILING_MARK_PATTERN = /起票:[ \t]*(?<mark>あり|なし)/gu
// The suffix of the operational recommendation column: approvals and whether to start, whose rows
// carry no filing mark.
const OPERATIONAL_SUFFIX = '運用'

// The filing marks of a work cell (each a yes or no word); empty when it carries none. A whole cell may
// hold one mark per option, so a reader asks whether any is the yes mark.
function filing_marks(cell: string): ReadonlyArray<string> {
	return [...cell.normalize('NFKC').matchAll(FILING_MARK_PATTERN)].map((match) =>
		group_of(match, 'mark'),
	)
}

// Each option's part of a work cell, or the whole cell when it does not list work per option.
function option_works(work: string): ReadonlyArray<string> {
	const parts = option_parts(work)

	return parts.length === 0 ? [work] : parts.map((part) => part.work)
}

function is_operational(lines: Array<string>): boolean {
	const header = lines.find((_line, index) => is_separator(lines[index + 1]))
	const cell = row_cells(header ?? '').find((name) => names_column(name, DECISION_COLUMN))

	return cell?.includes(OPERATIONAL_SUFFIX) === true
}

// joshuafolkken/kit#10026: the labels of the decision-table rows (a `DECISION_COLUMN` and a
// `WORK_COLUMN` header, the operational table aside) with an option whose work has no filing mark.
function unmarked_rows(text: string): ReadonlyArray<string> {
	return tables_of(text)
		.filter((table) => column_index(table, DECISION_COLUMN) !== -1 && !is_operational(table))
		.flatMap((table) => column_pairs(table, WORK_COLUMN))
		.filter(([, work]) => option_works(work).some((part) => filing_marks(part).length === 0))
		.map(([label]) => label)
}

// The work cells (`WORK_COLUMN`) of the options the person's answer picks from the reply's decision
// tables; none when the reply has no such table or the answer picks no option of it.
function chosen_work(reply: string, answer: string): ReadonlyArray<string> {
	const rows = tables_of(reply).flatMap((table) => table_rows(table))

	return chosen_options(rows, answer.normalize('NFKC')).flatMap((chosen) =>
		rows
			.filter((row) => row.row === chosen.row && chosen.option !== '')
			.map((row) => option_work(row.work, chosen.option)),
	)
}

const decision_table = {
	DECISION_COLUMN,
	DECISION_COLUMNS,
	TABLE_CELL,
	chosen_work,
	WORK_COLUMN,
	column_pairs,
	filing_marks,
	has_column_table,
	is_table_line,
	labels_in,
	missing_columns,
	row_labels,
	tables_of,
	unmarked_rows,
}

export { decision_table }
