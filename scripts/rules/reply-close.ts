import { session_language } from '#scripts/josh/session-language'
import { concise_reply } from './concise-reply'
import type { MeasuredRule } from './delivered-rules'
import { reply_prose } from './reply-prose'
import { stop_decision } from './stop-decision'

// A chat reply ends saying what comes next, or that nothing is left in the session, so a person
// closing the session need not ask: `prompts/collaboration-workflow/principles.md` → "concise-reply";
// the close lines are this file's.

// Either language's close is accepted, whatever the session language; the refusal names the session's.
const NEXT_LABEL = /^(?:次の一手|next)[*_]*\s*[:：]/iu
const NOTHING_LEFT: ReadonlyArray<string> = [
	'このセッションのやり残しはない',
	'nothing left in this session',
]
// The claim itself, worded as the close or not: what a one-line reply to an automated notice may not
// say while work is pending (`is_quiet_notice`). A simple check that catches the obvious wordings, not
// a parse of the sentence: another wording slipping through is an accepted limit, and the final call
// on whether to stop stays with the session writing the reply.
const NOTHING_LEFT_CLAIM =
	/やり残し(?:は(?:ない|無い|ありません)|なし|がありません)|nothing (?:is )?left/iu
const JA_NEXT_LABEL = '次の一手:'
const EN_NEXT_LABEL = 'Next:'
const JA_NEXT = `\`${JA_NEXT_LABEL} <次にすべきこと>\``
const EN_NEXT = `\`${EN_NEXT_LABEL} <what to do next>\``
const JA_CLOSE = `${JA_NEXT} か \`このセッションのやり残しはない\``
const EN_CLOSE = `${EN_NEXT} or \`Nothing left in this session\``
// A line with no letter or digit — blank, or left blank by the code, links and paths `reply_prose`
// takes out — separates paragraphs, so a close followed by bare URLs still ends the reply.
const CONTENT_PATTERN = /[\p{L}\p{N}]/u
const COUNTED_PATTERN = /[\p{L}\p{N}]/gu
// Letters and digits a one-line reply to an automated notice may hold and still owe no close — the
// notice brought nothing new, and the reply it follows already closed (`is_quiet_notice`).
const QUIET_NOTICE_LIMIT = 60
// A list item under the next-step line names one pending decision (`is_next_paragraph`).
const DECISION_ITEM_PATTERN = /^\s*(?:[-*+] |[・•] ?|\d+\. )/u
// The exemption as the prompt-time lines that ask for the standing closing notes state it.
const QUIET_NOTICE_EXEMPTION =
	'a one-line reply to a task notification or subagent hand-back that brings nothing new repeats none of the closing notes, and never says nothing is left while a task still runs: `principles.md` → "concise-reply"'

const SECTION = 'concise-reply'
// The constant opening `rule-value.ts` credits a Stop refusal to this row by.
const REASON_OPENING = `⛔ reply close: your reply's last paragraph has no close line of \`prompts/collaboration-workflow/principles.md\` → "${SECTION}"`
const BURIED_NOTE =
	' A table or list follows your close line: tables, command blocks and lists go before the close paragraph.'
// joshuafolkken/kit#9004: the nothing-left close is false while work this session launched still runs.
const PENDING_OPENING =
	'⛔ reply close: your reply closes saying nothing is left in this session while a background task it launched is still running or its completion notice is undelivered'
// joshuafolkken/kit#9638: a turn a notice opened while a delegated subagent is still out holds only
// answers no pending report can change; the hook cannot tell those apart, so it asks once and the
// loop-breaker passes the one-line rewrite, or the reply sent again when it holds only those — changed
// only as the language and close notes appended to the refusal ask.
const SETTLED = 'answers no pending report can change'
const WAITING_OPENING = `⛔ reply wait: a delegated report is out, so this reply holds only ${SETTLED}`
// joshuafolkken/kit#9662: a numbered row the person must act on, left off the close, is missed.
const OMITTED_OPENING =
	'⛔ reply close: your close paragraph leaves out numbered rows of your reply that wait on the user'
// A numbered row of a list or a table: `1. …`, `1) …`, `| 1 | …`.
const NUMBERED_ROW_PATTERN = /^\s*(?:\|\s*)?(\d+)(?:[.)）]\s|\s*\|)/u
// A row that waits on the person: a recommendation, or a decision, approval or action of theirs —
// unless the row says nothing waits. A simple check of the obvious words, not a parse of the row.
const PENDING_ROW_PATTERN = /推奨|判断|承認|操作|recommend|decision|\bdecide\b|approve|approval/iu
const NO_WAIT_PATTERN = /不要|なし|済み|\bnone\b|\bnot needed\b|\bdone\b/iu
const NUMBER_PATTERN = /\d+/gu

function is_next(line: string): boolean {
	return NEXT_LABEL.test(stop_decision.bare_line(line))
}

function is_nothing_left(line: string): boolean {
	const lower = stop_decision.bare_line(line).toLowerCase()

	return NOTHING_LEFT.some((close) => lower.startsWith(close))
}

function is_close(line: string): boolean {
	return is_next(line) || is_nothing_left(line)
}

function paragraphs_of(message: string): ReadonlyArray<ReadonlyArray<string>> {
	const paragraphs: Array<Array<string>> = [[]]

	for (const line of reply_prose.prose_of(message).split('\n')) {
		if (CONTENT_PATTERN.test(line)) paragraphs.at(-1)?.push(line)
		else paragraphs.push([])
	}

	return paragraphs.filter((paragraph) => paragraph.length > 0)
}

function last_paragraph(message: string): ReadonlyArray<string> {
	return paragraphs_of(message).at(-1) ?? []
}

// A table or list placed after the close paragraph — the close is there, just no longer last.
function is_buried(message: string): boolean {
	const paragraphs = paragraphs_of(message)
	const tail = paragraphs.at(-1) ?? []
	if (CONTENT_PATTERN.test(reply_prose.narrative_of(tail.join('\n')))) return false

	return paragraphs.slice(0, -1).some((paragraph) => paragraph.some((line) => is_close(line)))
}

function is_short_line(text: string): boolean {
	if (text.includes('\n')) return false

	return (text.match(COUNTED_PATTERN)?.length ?? 0) <= QUIET_NOTICE_LIMIT
}

// One pending decision under the next-step line: a short list item — no table row, code fence or prose.
function is_decision_item(line: string): boolean {
	return DECISION_ITEM_PATTERN.test(line) && is_short_line(line)
}

// The no-news one-liner while user decisions are pending: one short next-step line with the pending
// decisions listed under it, one short list item each — the whole reply is bounded, so a table, code
// block or long list under the line is not the one-liner.
function is_next_paragraph(text: string): boolean {
	const [head = '', ...items] = text.split('\n')

	return is_short_line(head) && is_next(head) && items.every((line) => is_decision_item(line))
}

function is_quiet_form(text: string): boolean {
	return is_short_line(text) || is_next_paragraph(text)
}

// **A one-line reply to an automated notice that brought nothing new owes no close**: the reply that
// notice follows already gave the close and the standing notes. `is_notice_turn` is
// `last_prompt.is_notice_turn` — false on a turn the person opened, which keeps every rule. Only the
// missing close line is exempt: a nothing-left claim anywhere in it while work is pending
// (`is_pending`) is still checked (joshuafolkken/kit#9004).
function is_quiet_notice(message: string, is_notice_turn: boolean, is_pending: boolean): boolean {
	if (!is_notice_turn || (is_pending && NOTHING_LEFT_CLAIM.test(message))) return false

	return is_quiet_form(message.trim())
}

// `prompt` is the person's last prompt — `undefined` when it could not be read, and then nothing is
// refused. A code-block-only reply is a fixed output; a `Recommended:` line is the next step itself.
function is_checked(message: string, prompt: string | undefined): boolean {
	return prompt !== undefined && stop_decision.decision_of(message) === undefined
}

function is_open(message: string, prompt: string | undefined): boolean {
	if (!is_checked(message, prompt)) return false
	const paragraph = last_paragraph(message)

	return paragraph.length > 0 && paragraph.every((line) => !is_close(line))
}

// `is_pending` — a background task this session launched has not finished, or its completion notice
// is undelivered. A next-step line beside the nothing-left close names what remains.
function is_premature(message: string, prompt: string | undefined, is_pending: boolean): boolean {
	if (!is_pending || !is_checked(message, prompt)) return false
	const paragraph = last_paragraph(message)

	return (
		paragraph.some((line) => is_nothing_left(line)) && paragraph.every((line) => !is_next(line))
	)
}

function next_label(lang: string): string {
	return session_language.is_japanese(lang) ? JA_NEXT_LABEL : EN_NEXT_LABEL
}

// `is_waiting` — the turn a notice opened while a subagent this session delegated to has not returned.
// An answer a pending report could change waits for it, so a reply longer than one short line is
// sent back; the rewrite repeats nothing already shown.
function waiting_reason(
	message: string,
	prompt: string | undefined,
	is_waiting: boolean,
	lang: string,
): string | undefined {
	if (!is_waiting || !is_checked(message, prompt) || is_quiet_form(message.trim())) return undefined
	const label = next_label(lang)

	return `${WAITING_OPENING}. Nothing else here → resend, changed only as later notes ask; else rewrite as one line naming what you wait for, repeating nothing already shown but \`${label}\`; with user decisions pending, that line is \`${label}\` listing them below: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function next_form(lang: string): string {
	return session_language.is_japanese(lang) ? JA_NEXT : EN_NEXT
}

// joshuafolkken/kit#9004: while work is pending the nothing-left close is false, so only the next-step form is offered.
function close_form(lang: string, is_pending = false): string {
	if (is_pending) return next_form(lang)

	return session_language.is_japanese(lang) ? JA_CLOSE : EN_CLOSE
}

function close_note(lang: string, is_pending = false): string {
	return ` End its last paragraph with ${close_form(lang, is_pending)}.`
}

function pending_note(lang: string): string {
	return ` Wait for the task (its completion notice resumes you), stop it, or close with ${next_form(lang)} naming it instead.`
}

function pending_row_number(line: string): ReadonlyArray<string> {
	const number = NUMBERED_ROW_PATTERN.exec(line)?.[1]

	if (number === undefined || NO_WAIT_PATTERN.test(line)) return []

	return PENDING_ROW_PATTERN.test(line) ? [number] : []
}

// Where the close starts in its paragraph: the close line, or the paragraph's top when it has none.
function close_start(paragraph: ReadonlyArray<string>): number {
	return Math.max(
		paragraph.findIndex((line) => is_close(line)),
		0,
	)
}

// The numbers of rows above the close that wait on the person and that the close does not cite by
// number. Rows under the close line are its own list; rows above it in its paragraph are the body's.
function omitted_rows(message: string): ReadonlyArray<string> {
	const paragraphs = paragraphs_of(message)
	const last = paragraphs.at(-1) ?? []
	const start = close_start(last)
	const cited = new Set(last.slice(start).join('\n').match(NUMBER_PATTERN))
	const numbers = [...paragraphs.slice(0, -1).flat(), ...last.slice(0, start)].flatMap((line) =>
		pending_row_number(line),
	)

	return [...new Set(numbers)].filter((number) => !cited.has(number))
}

function omission_note(omitted: ReadonlyArray<string>, lang: string): string {
	return ` Rows left out: ${omitted.join(', ')}. Name each by its number on ${next_form(lang)} or the list under it.`
}

function build_omission_reason(omitted: ReadonlyArray<string>, lang: string): string {
	return `${OMITTED_OPENING}.${omission_note(omitted, lang)} Reply with only the close paragraph: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function checked_omissions(message: string, prompt: string | undefined): ReadonlyArray<string> {
	return is_checked(message, prompt) ? omitted_rows(message) : []
}

// The instruction the over-long refusal carries too, so one rewrite fixes both; empty for a closed reply.
function note_of(
	message: string,
	prompt: string | undefined,
	lang: string,
	is_pending: boolean,
): string {
	if (is_open(message, prompt)) return close_note(lang, is_pending)
	if (is_premature(message, prompt, is_pending)) return pending_note(lang)
	const omitted = checked_omissions(message, prompt)

	return omitted.length > 0 ? omission_note(omitted, lang) : ''
}

// The refusal carries the section itself, so the repair needs no read. The rest of the reply was
// already shown, so the repair is the close paragraph alone.
function build_reason(
	lang: string,
	root?: string,
	is_close_buried = false,
	is_pending = false,
): string {
	const buried = is_close_buried ? BURIED_NOTE : ''
	const head = `${REASON_OPENING}.${buried} Reply with only the close paragraph, ending with ${close_form(lang, is_pending)} — do not repeat your previous reply.`
	const body = concise_reply.section_text(root)

	return body === undefined ? head : `${head}\n\n${body}`
}

function build_pending_reason(lang: string): string {
	return `${PENDING_OPENING}.${pending_note(lang)} The close is written only when no promise, ${next_form(lang)} or deferral is left: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function reason_of(
	message: string,
	prompt: string | undefined,
	lang: string,
	is_pending: boolean,
): string | undefined {
	if (is_open(message, prompt)) return build_reason(lang, undefined, is_buried(message), is_pending)
	if (is_premature(message, prompt, is_pending)) return build_pending_reason(lang)
	const omitted = checked_omissions(message, prompt)

	return omitted.length > 0 ? build_omission_reason(omitted, lang) : undefined
}

const ROW: MeasuredRule = {
	id: 'reply-close',
	reason: REASON_OPENING,
	stop_reasons: [PENDING_OPENING, WAITING_OPENING, OMITTED_OPENING],
	about: {
		title: 'Reply close',
		topic: `\`principles.md\` → "${SECTION}"`,
		entry: 'pnpm josh stop:guard',
		fires:
			'a reply whose last paragraph has no `次の一手:` / `Next:` line and no `このセッションのやり残しはない` / `Nothing left in this session` line, or closes with the nothing-left line and no `次の一手:` / `Next:` line while a background task (command, subagent or undelivered completion notice) is pending, or a reply with a numbered list or table row naming a recommendation or a decision (`推奨` / `判断` / `承認` / recommend / decision / approve) whose number its close paragraph does not cite, or a reply longer than one line of at most `QUIET_NOTICE_LIMIT` letters (a `次の一手:` / `Next:` line with a list under it counts as one) on a turn a notice opened while a delegated subagent has not returned. Blocks the stop',
		quiet:
			'a `次の一手:` / `Next:` line followed by a list in the same paragraph (every decision pending on the user listed, the recommended one on the line — every numbered row of the reply that waits on the user cited by its number), a reply with a `Recommended:` decision, a reply that is only a code block (a fixed output), a held stop with no decision (its own refusal asks for the close), a one-line reply of at most `QUIET_NOTICE_LIMIT` letters, or one such `次の一手:` / `Next:` line with the pending decisions listed under it, on a turn a task notification or subagent hand-back opened (unless it says nothing is left while a background task is pending), no prompt of the person’s on the transcript tail, or an unattended session (headless, a lane child, the backlogrun parent)',
	},
}

const reply_close = {
	BURIED_NOTE,
	OMITTED_OPENING,
	PENDING_OPENING,
	QUIET_NOTICE_EXEMPTION,
	QUIET_NOTICE_LIMIT,
	REASON_OPENING,
	ROW,
	WAITING_OPENING,
	build_pending_reason,
	build_reason,
	close_note,
	is_open,
	is_premature,
	is_quiet_notice,
	note_of,
	pending_note,
	reason_of,
	waiting_reason,
}

export { reply_close }
