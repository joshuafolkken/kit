import { issue_citation } from './issue-citation'

// The predicate behind the `reply-url` row of the stop guard: `principles.md` → "concise-reply" writes a
// URL in a reply as a markdown link or as a bare URL ended by a space or the line end. A terminal's link
// detection runs a bare URL on to the next whitespace, so `（https://…/N）。` opens `…/N）。`.
//
// **Read only the run's own prose** (`issue_citation.prose_lines` — no fenced block, no quote line),
// with inline code, whole markdown links (label and target — a label may be the URL itself) and `<…>`
// angle-bracket links removed: each of those ends the URL itself.

const ENDED_URL_PATTERNS = [/`[^`\n]*`/gu, /\[[^[\]\n]*\]\([^)\s]*\)/gu, /<https?:\/\/[^>\s]*>/gu]
// A bare URL whose run of printable ASCII reaches a non-ASCII character with no space between.
const RUN_ON_URL_PATTERN = /https?:\/\/[!-~]*[^\s!-~]/u

const REASON =
	'⛔ reply url: a bare URL in your reply runs straight into a non-ASCII character (full-width ' +
	'punctuation or a bracket), which the terminal takes into the link. Write it as a markdown link ' +
	'`[#N](https://…)` or end the bare URL with a half-width space or the line end, and never wrap it in ' +
	'full-width brackets (`principles.md` → "concise-reply"). Do not repeat the rest of your previous reply.'

function without_ended_urls(line: string): string {
	let text = line
	for (const pattern of ENDED_URL_PATTERNS) text = text.replace(pattern, '')

	return text
}

// Whether a line of the reply's own prose holds a bare URL followed directly by a non-ASCII character.
function has_run_on_url(message: string): boolean {
	return issue_citation
		.prose_lines(message)
		.some((line) => RUN_ON_URL_PATTERN.test(without_ended_urls(line)))
}

const reply_url = { REASON, has_run_on_url }

export { reply_url }
