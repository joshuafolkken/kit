import { issue_citation } from './issue-citation'

// The predicate behind the `command-block` row of the stop guard: `principles.md` → "concise-reply" puts
// every command the user runs in a standalone ```sh block, never in a table cell or a list item, where
// it cannot be copied whole.
//
// **Read the way `deferral-owner.ts` reads**: only the run's own prose (`issue_citation.prose_lines` — no
// fenced block, no quote line). A span counts as a command when it holds `&&`, or opens with a command
// head followed by at least three more words — so a bare name such as `pnpm josh gate` stays quiet (a
// short command slips through too, an accepted trade-off).

// A table row or a list item.
const STRUCTURE_LINE_PATTERN = /^\s*(?:\||[-*] |\d+\. )/u
const CODE_SPAN_PATTERN = /`([^`\n]+)`/gu
const COMMAND_PATTERN = /^(?:cd|gh|git|pnpm)(?:\s+\S+){3,}/u
const CHAIN = '&&'

const REASON =
	'⛔ command block: a table cell or list item of your reply holds a command for the user. Move each ' +
	'command into its own ```sh block after the table or list, one line pasted as is ' +
	'(`principles.md` → "concise-reply"). Do not repeat the rest of your previous reply.'

function is_command(span: string): boolean {
	const text = span.trim()

	return text.includes(CHAIN) || COMMAND_PATTERN.test(text)
}

function holds_command(line: string): boolean {
	if (!STRUCTURE_LINE_PATTERN.test(line)) return false

	const matches: Array<RegExpExecArray> = [...line.matchAll(CODE_SPAN_PATTERN)]

	return matches.some((match: RegExpExecArray) => is_command(match[1] ?? ''))
}

// Whether a table row or list item of the reply's own prose carries a command in an inline code span.
function has_inline_command(message: string): boolean {
	return issue_citation.prose_lines(message).some((line) => holds_command(line))
}

const command_block = { REASON, has_inline_command }

export { command_block }
