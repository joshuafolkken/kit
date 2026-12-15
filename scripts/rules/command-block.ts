import { issue_citation } from './issue-citation'

// The predicate behind the `command-block` row of the stop guard: `principles.md` → "concise-reply" puts
// every command the user runs in a standalone ```sh block, never in a table cell or a list item, where
// it cannot be copied whole.
//
// **Read the way `deferral-owner.ts` reads**: only the run's own prose (`issue_citation.prose_lines` — no
// fenced block, no quote line). **Only a command handed over counts**: a list item that is one code span
// or opens with a run word before it, or a table row whose last cell is one code span. A command cited
// with its result (`` `x` — green ``, a cell followed by an outcome cell) or explained in the item stays
// quiet. The span is a command when it opens with a command head followed by `&&` or at least three more
// words — so a bare name such as `pnpm josh gate` stays quiet (a short command slips through too, an
// accepted trade-off).

const TABLE_ROW_PATTERN = /^\s*\|/u
const LIST_MARKER_PATTERN = /^\s*(?:[-*]|\d+\.)\s+/u
const WHOLE_SPAN_PATTERN = /^`([^`\n]+)`$/u
const RUN_WORD_SPAN_PATTERN = /^(?:run|実行して|実行)\s*`([^`\n]+)`/iu
const COMMAND_HEAD_PATTERN = /^(?:cd|gh|git|pnpm)\s/u
const COMMAND_PATTERN = /^(?:cd|gh|git|pnpm)(?:\s+\S+){3,}/u
const CHAIN = '&&'
const CELL = '|'

const REASON =
	'⛔ command block: a table cell or list item of your reply holds a command for the user. Move each ' +
	'command into its own ```sh block after the table or list, one line pasted as is ' +
	'(`principles.md` → "concise-reply"). Do not repeat the rest of your previous reply.'

function is_command(span: string): boolean {
	const text = span.trim()
	if (!COMMAND_HEAD_PATTERN.test(text)) return false

	return text.includes(CHAIN) || COMMAND_PATTERN.test(text)
}

function last_cell(line: string): string {
	const cells = line
		.split(CELL)
		.map((cell) => cell.trim())
		.filter((cell) => cell.length > 0)

	return cells.at(-1) ?? ''
}

// The part of a table row or list item that could hand over a command; `undefined` for other lines.
function handed_part(line: string): string | undefined {
	if (TABLE_ROW_PATTERN.test(line)) return last_cell(line)
	if (!LIST_MARKER_PATTERN.test(line)) return undefined

	return line.replace(LIST_MARKER_PATTERN, '').trim()
}

function handed_span(part: string): string | undefined {
	return (WHOLE_SPAN_PATTERN.exec(part) ?? RUN_WORD_SPAN_PATTERN.exec(part))?.[1]
}

function holds_command(line: string): boolean {
	const part = handed_part(line)
	const span = part === undefined ? undefined : handed_span(part)

	return span !== undefined && is_command(span)
}

// Whether a table row or list item of the reply's own prose hands over a command in an inline code span.
function has_inline_command(message: string): boolean {
	return issue_citation.prose_lines(message).some((line) => holds_command(line))
}

const command_block = { REASON, has_inline_command }

export { command_block }
