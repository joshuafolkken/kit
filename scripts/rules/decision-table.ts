// The decision table a reply lays out a decision asked of the person in — a Markdown table whose header
// names the recommendation column (`DECISION_COLUMN`). Read by `reply-close.ts` (a close listing a
// decision needs one) and `design-consultation.ts` (a design decision needs the unit); here so neither
// imports the other for it.

const DECISION_COLUMN = '推奨と理由'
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

const decision_table = {
	DECISION_COLUMN,
	TABLE_CELL,
	column_pairs,
	has_column_table,
	is_table_line,
	tables_of,
}

export { decision_table }
