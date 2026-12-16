// The printing-side formatter that keeps a bare `#N` out of session-facing output, and the bare-`#N`
// predicate it is checked against.
//
// **Session-facing output cites an Issue as a number-link, never a bare `#N`.** `CLAUDE.md` and
// `prompts/collaboration-workflow/issue-citation.md` require `[#<N>](https://github.com/<owner>/<repo>/issues/<N>) — <short summary>`
// in what the person reads: a bare `#123` is not clickable and does not say which repository's Issue
// it is.
//
// **The detection is what is genuinely a bare citation**: a `#N` inside a fenced code block, inside an
// inline-code span, on a quote line, or right after `PR` / `pull request` is not a citation slip and is
// skipped. The scan is line-based so each exclusion is decided from the one line the mention sits on.
//
// **`linkify` runs that same scan the other way**: a command whose stdout a run copies into its reply
// passes the text through it, and every bare `#N` the predicate would flag is rewritten to `[#N](url)`
// — which the predicate then reads as linked, so the reference is fixed where it is printed. The same
// exclusions hold, so a `#N` in a fenced example or an already-linked reference is left untouched.

import { issue_cite } from '#scripts/issue/issue-cite'

// An Issue number: `#` and its digits. One quantifier, no backtracking — the `#N` alone locates the
// mention, and any `owner/repo` prefix is read off the surrounding text (`repo_prefix`) rather than
// folded into the pattern, so the scan never carries two variable-length segments (sonar super-linear).
const ISSUE_NUMBER = /#\d+/gu
// The characters that bound an `owner/repo` prefix: whitespace, another `#`, and the brackets a
// citation or prose wraps a reference in. Tested one character at a time by the prefix scan, so that
// scan stays linear.
const REFERENCE_BOUNDARY = /[\s#()[\]<>|]/u
// A well-formed `owner/repo`: exactly one slash between two non-empty segments — the same shape
// `issue:cite`'s parser accepts. A path-like run (`src/lib`, `a/b/c`) is not one, so it is not linked
// as a repository.
const OWNER_REPO = /^[^\s/#]+\/[^\s/#]+$/u
// A markdown link: `[text](target)`. Each class excludes *both* of its delimiters — no `[`/`]` in the
// text, no `(`/`)` in the target — so neither star is ambiguous against a nested bracket and there is
// nothing to backtrack.
const MARKDOWN_LINK = /\[[^[\]]*\]\([^()]*\)/gu
// What continues a `#N` into something longer, read off the two characters after its last digit: a
// word character (a hex color, `#1e90ff`) or a hyphen and a letter (a heading anchor, `#12-setup`) —
// never an Issue number. A hyphen before a digit or `#` is a range
// (`#12-#15`, `#3-5`), whose first number is still a citation.
const NUMBER_CONTINUATION = /^(?:\w|-[a-z])/iu
// The width of the window `NUMBER_CONTINUATION` reads: a hyphen and the letter after it.
const CONTINUATION_WIDTH = 2
// What, in the run of non-boundary characters before a `#N`, glues it into a longer token: the `&` of
// an HTML entity (`&#39;`), the `.` of a file fragment (`README.md#12`), the `/` of a path or URL
// fragment (`src/lib/x#5`, `example.com/#12`). Any other lead leaves it a citation — a repository
// without its owner (`kit#12`), a verb (`fixes#12`), prose in a non-Latin script or emphasis
// (`**#12**`) is a slip all the same. A well-formed `owner/repo#N` is read off `repo_prefix` first.
const GLUED_LEAD = /[&./]/u
// A fenced-code delimiter line: three or more backticks or tildes after optional indentation — both
// delimiters CommonMark allows. Toggling on each one brackets the fenced block, so a `closes #N` shown
// in a `gh api` example never reads as a slip whichever fence the reply drew it with.
const FENCE_MARKER = /^\s*(?:`{3,}|~{3,})/u
// A quote line: a `>` after optional indentation. An Issue body quoted back carries its own `#N`, and
// a quote is not the run's own citation.
const QUOTE_LINE = /^\s*>/u
// A `#N` written as a PR reference: `PR` or `pull request` (word-bounded) right before it. `#N` alone
// cannot tell an Issue from a PR, but the preceding word can, and reading it needs no network round
// trip inside the hook.
const PR_PREFIX = /\b(?:pr|pull request)\s*$/iu
// Two backticks bracket one inline-code span, so an odd count of them before an index means the index
// sits inside a span.
const BACKTICK_PAIR = 2

// Whether a markdown link covers `index`, text or target alike. A `#N` in the text is the approved
// `[#N](url)` citation; one in the target is a page fragment (`[setup](#12)`), not an Issue.
function link_covers(link: RegExpMatchArray, index: number): boolean {
	const start = link.index ?? 0

	return index >= start && index < start + link[0].length
}

// The line is searched for a link covering this index, so `see [#12](url) and #34` reads the first as
// linked and the second as bare. The scan is line-based (`is_bare_at` passes one line), so a link and
// the `#N` it wraps must sit on the same line — which they always do.
function is_linked_at(line: string, index: number): boolean {
	for (const link of line.matchAll(MARKDOWN_LINK)) {
		if (link_covers(link, index)) return true
	}

	return false
}

// The run of non-boundary characters that ends at the `#` — what `repo_prefix` keeps when it is an
// `owner/repo` and `is_glued` weighs when it is not.
function lead_token(message: string, hash_index: number): string {
	let start = hash_index
	while (start > 0 && !REFERENCE_BOUNDARY.test(message.charAt(start - 1))) start -= 1

	return message.slice(start, hash_index)
}

// The `owner/repo` written immediately before a `#N`, or '' when the mention is bare — the run of
// non-boundary characters ending at the `#`, kept only when it holds a `/`. Read backwards a
// character at a time so a repository name of any length costs its own length and no more.
function repo_prefix(message: string, hash_index: number): string {
	const token = lead_token(message, hash_index)

	return OWNER_REPO.test(token) ? token : ''
}

// Whether the index sits inside an inline-code span: an odd number of backticks precede it on the line.
function is_inline_code_at(line: string, index: number): boolean {
	const backticks = line.slice(0, index).split('`').length - 1

	return backticks % BACKTICK_PAIR === 1
}

// Whether the `#N` at this index on the line is a real bare citation rather than an excluded mention —
// a linked reference, an inline-code span, or a PR reference read off the word before it.
function is_bare_at(line: string, index: number): boolean {
	if (is_linked_at(line, index) || is_inline_code_at(line, index)) return false

	return !PR_PREFIX.test(line.slice(0, index))
}

// One bare reference and where it sits on its line: the `#N` text, the index its `#` starts at, and
// the `owner/repo` prefix that precedes it (or ''). Shared so the collector and `linkify` read the
// line the same way and cannot drift about what counts as bare.
interface LineReference {
	index: number
	prefix: string
	text: string
}

// Whether the `#N` is part of a longer token rather than an Issue number of its own — continued past
// its digits, or led by an entity, file or path run (`GLUED_LEAD`) that is not an `owner/repo`.
function is_glued(line: string, reference: LineReference): boolean {
	const end = reference.index + reference.text.length

	if (NUMBER_CONTINUATION.test(line.slice(end, end + CONTINUATION_WIDTH))) return true

	return reference.prefix === '' && GLUED_LEAD.test(lead_token(line, reference.index))
}

// The bare references on one line, in order — the glued tokens (`is_glued`) and the excluded mentions
// (linked, inline-code, PR, `is_bare_at`) already dropped, so a caller acts on citations alone.
function line_references(line: string): ReadonlyArray<LineReference> {
	const references: Array<LineReference> = []

	for (const match of line.matchAll(ISSUE_NUMBER)) {
		const reference = { index: match.index, prefix: repo_prefix(line, match.index), text: match[0] }

		if (!is_glued(line, reference) && is_bare_at(line, match.index)) references.push(reference)
	}

	return references
}

// The bare references on one non-excluded line are appended in order, each carrying its `owner/repo`
// prefix when it had one.
function collect_line_references(line: string, found: Array<string>): void {
	for (const reference of line_references(line)) found.push(`${reference.prefix}${reference.text}`)
}

function closes_fence(line: string, marker: string, fence: string): boolean {
	return marker.startsWith(fence) && line.trim() === marker
}

function fence_after(line: string, fence: string): string {
	const match = FENCE_MARKER.exec(line)
	if (match === null) return fence
	const marker = match[0].trimStart()
	if (fence === '') return marker

	return closes_fence(line, marker, fence) ? '' : fence
}

// Skip through a matching closing fence, including unlike or shorter delimiters inside it.
function lines_outside_fences(message: string): ReadonlyArray<string> {
	const lines: Array<string> = []
	let fence = ''

	for (const line of message.split('\n')) {
		fence = fence_after(line, fence)
		if (fence === '' && !FENCE_MARKER.test(line)) lines.push(line)
	}

	return lines
}

// The run's own prose: the lines outside every fenced-code block and off every quote line. Shared with
// the filing-offer row of the stop guard, which asks the same "is this the
// run speaking, not an example or a quote" question of the same reply.
function prose_lines(message: string): ReadonlyArray<string> {
	return lines_outside_fences(message).filter((line) => !QUOTE_LINE.test(line))
}

// The bare references in the message, in the order they appear and de-duplicated. Fenced-code blocks
// and quote lines are skipped, so a `#N` shown in an example or quoted from an Issue body is not read
// as the run's own citation.
function bare_references(message: string): ReadonlyArray<string> {
	const found: Array<string> = []

	for (const line of prose_lines(message)) collect_line_references(line, found)

	return [...new Set(found)]
}

function has_bare_reference(message: string): boolean {
	return bare_references(message).length > 0
}

// Where one bare reference sits in the whole message and the URL it links to: `start` is the first
// character of its `owner/repo` prefix (or of its `#N`), `end` is one past its last digit — JS string
// indices, so UTF-16 code units, the unit a Telegram `text_link` entity's offset is counted in.
interface LinkSpan {
	end: number
	start: number
	url: string
}

// One bare reference on a line, placed at the line's offset in the message. A qualified mention links
// to its own repository, a same-repo one to `default_slug`; the URL is `issue-cite`'s own assembly,
// reused rather than restated so the two agree on the shape of a link.
function reference_span(reference: LineReference, offset: number, default_slug: string): LinkSpan {
	const slug = reference.prefix === '' ? default_slug : reference.prefix
	const start = offset + reference.index - reference.prefix.length
	const end = offset + reference.index + reference.text.length

	return { end, start, url: issue_cite.issue_url(slug, reference.text.slice(1)) }
}

// A line is linked only outside a fenced block and off a quote line, and never the fence delimiter
// itself — the same three exclusions `bare_references` reads, so what is left bare is exactly what the
// predicate would not have flagged.
function line_spans(
	line: string,
	offset: number,
	slug: string,
	is_in_fence: boolean,
): ReadonlyArray<LinkSpan> {
	if (is_in_fence || FENCE_MARKER.test(line) || QUOTE_LINE.test(line)) return []

	return line_references(line).map((reference) => reference_span(reference, offset, slug))
}

// Every bare reference in the message as a span against `slug` (`owner/repo`), in order. Fence state
// is carried across lines, since a fenced block spans them. The one scan both `linkify` and a send
// boundary that links by position (Telegram's `text_link` entities) read, so the two cannot drift.
function link_spans(message: string, slug: string): ReadonlyArray<LinkSpan> {
	const spans: Array<LinkSpan> = []
	let fence = ''
	let offset = 0

	for (const line of message.split('\n')) {
		fence = fence_after(line, fence)
		spans.push(...line_spans(line, offset, slug, fence !== ''))
		offset += line.length + 1
	}

	return spans
}

// Whether `slug` is a well-formed `owner/repo` — the shape a span's URL needs from its default slug.
function is_owner_repo(slug: string): boolean {
	return OWNER_REPO.test(slug)
}

// Session-facing text with every bare `#N` rewritten to a number-link against `slug` (`owner/repo`),
// so a command's stdout a run copies into its reply carries links rather than the bare references that
// fed the duplicate reply. The label is the reference exactly as it was written — `#N` or
// `owner/repo#N` — so the reader sees the number they would have, now clickable.
function linkify(message: string, slug: string): string {
	let result = ''
	let cursor = 0

	for (const span of link_spans(message, slug)) {
		result += `${message.slice(cursor, span.start)}[${message.slice(span.start, span.end)}](${span.url})`
		cursor = span.end
	}

	return result + message.slice(cursor)
}

const issue_citation = {
	bare_references,
	has_bare_reference,
	is_owner_repo,
	link_spans,
	linkify,
	prose_lines,
}

export { issue_citation }
export type { LinkSpan }
