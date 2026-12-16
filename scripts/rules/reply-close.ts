import { session_language } from '#scripts/josh/session-language'
import { concise_reply } from './concise-reply'
import { decision_table } from './decision-table'
import type { MeasuredRule } from './delivered-rules'
import { reply_prose } from './reply-prose'
import { stop_decision } from './stop-decision'

// A chat reply ends saying what comes next — "none" when nothing is left in the session — and which
// agent-instruction gaps the session found, so a person closing the session need not ask:
// `prompts/collaboration-workflow/principles.md` → "concise-reply"; the close lines are this file's.
// Only the labels are checked: what the agent-instructions line says per mode is the prompt rule's.

// Either language's close is accepted, whatever the session language; the refusal names the session's.
const NEXT_LABEL = /^(?:次の一手|next)[*_]*\s*[:：]/iu
const AGENT_LABEL = /^(?:エージェント指示|agent instructions)[*_]*\s*[:：]/iu
// A next-step value saying nothing is left: "none" in either language, as a word of its own.
const NONE_VALUE = /^(?:なし|無し|none)(?![\p{L}\p{N}])/iu
// The claim itself, worded as the close or not: what a one-line reply to an automated notice may not
// say while work is pending (`is_quiet_notice`). A simple check that catches the obvious wordings, not
// a parse of the sentence: another wording slipping through is an accepted limit, and the final call
// on whether to stop stays with the session writing the reply.
const NOTHING_LEFT_CLAIM =
	/やり残し(?:は(?:ない|無い|ありません)|なし|がありません)|nothing (?:is )?left/iu
const JA_NEXT_LABEL = '次の一手:'
const EN_NEXT_LABEL = 'Next:'
const JA_AGENT_LABEL = 'エージェント指示:'
const EN_AGENT_LABEL = 'Agent instructions:'
const JA_NONE = 'なし'
const EN_NONE = 'none'
const JA_NEXT = `\`${JA_NEXT_LABEL} <次にすべきこと>\``
const EN_NEXT = `\`${EN_NEXT_LABEL} <what to do next>\``
const JA_AGENT = `\`${JA_AGENT_LABEL} <指示の記載漏れ>\``
const EN_AGENT = `\`${EN_AGENT_LABEL} <instruction gaps>\``
// The agent line comes before the next-step line: a line right after a list item joins that item
// (Markdown lazy continuation), and the pending decisions are listed under the next-step line.
const JA_CLOSE = `${JA_AGENT}、${JA_NEXT}（やり残しがなければ \`${JA_NEXT_LABEL} ${JA_NONE}\`）`
const EN_CLOSE = `${EN_AGENT}, then ${EN_NEXT} (\`${EN_NEXT_LABEL} ${EN_NONE}\` when nothing is left)`
const JA_PENDING_CLOSE = `${JA_AGENT}、${JA_NEXT}`
const EN_PENDING_CLOSE = `${EN_AGENT}, then ${EN_NEXT}`
// While a delegated subagent is out the agent line is written only when something changed; the reply
// once every delegated subagent is back carries it always.
const JA_DELEGATED_CLOSE = `${JA_NEXT}（${JA_AGENT} はその上に、新しい記載漏れか新しく抱えた直しがあるときだけ）`
const EN_DELEGATED_CLOSE = `${EN_NEXT}, with ${EN_AGENT} above it only when something changed (a new gap or a new held change)`
// A line with no letter or digit — blank, or left blank by the code, links and paths `reply_prose`
// takes out — separates paragraphs, so a close followed by bare URLs still ends the reply.
const CONTENT_PATTERN = /[\p{L}\p{N}]/u
const COUNTED_PATTERN = /[\p{L}\p{N}]/gu
// Letters and digits each close line of a no-news reply to an automated notice may hold — the notice
// brought nothing new, so the reply is its close alone (`is_quiet_notice`).
const QUIET_NOTICE_LIMIT = 60
// A list item under the close lines names one pending decision (`is_quiet_form`).
const DECISION_ITEM_PATTERN = /^\s*(?:[-*+] |[・•] ?|\d+\. )/u

const SECTION = 'concise-reply'
// The constant opening `rule-value.ts` credits a Stop refusal to this row by.
const REASON_OPENING = `⛔ reply close: your reply's last paragraph lacks a close line of \`prompts/collaboration-workflow/principles.md\` → "${SECTION}"`
const BURIED_NOTE =
	' A table or list follows your close line: tables, command blocks and lists go before the close paragraph.'
// joshuafolkken/kit#9004: the nothing-left close is false while work this session launched still runs.
const PENDING_OPENING =
	'⛔ reply close: your reply closes saying nothing is left in this session while a background task it launched is still running or its completion notice is undelivered'
// joshuafolkken/kit#9638: a turn a notice opened while a subagent delegated since the person's last
// prompt is still out holds its close lines alone — the summary waits until every report from that
// prompt is back. The loop-breaker passes the rewrite. A refused reply is already on screen, so the
// remedy never sends it again: a resend shows the person the same reply twice.
const WAITING_OPENING =
	"⛔ reply wait: a delegated report is out, so this reply waits until every report from the person's last prompt is back"
// joshuafolkken/kit#9662: a numbered row the person must act on, left off the close, is missed.
const OMITTED_OPENING =
	'⛔ reply close: your close paragraph leaves out numbered rows of your reply that wait on the user'
// joshuafolkken/kit#9803: a close listing a decision the person must take, with no table laying it out.
const TABLE_OPENING =
	'⛔ reply close: your close lists a decision waiting on the user and this reply has no decision table'
// What a refused reply is rewritten as: its close, and a decision table only for a decision it lists
// that no table has shown — so the rewrite of a reply that owed a table can carry one.
const CLOSE_ONLY =
	'Reply with only the close paragraph, with a decision table above it only for a decision it lists that no table has shown'
// A numbered row of a list or a table: `1. …`, `1) …`, `| 1 | …`.
const NUMBERED_ROW_PATTERN = /^\s*(?:\|\s*)?(\d+)(?:[.)）]\s|\s*\|)/u
// A decision of the person's: a recommendation, a decision or an approval. A simple check of the
// obvious words, not a parse of the line.
const DECISION_WORDS = String.raw`推奨|判断|承認|recommend|decision|\bdecide\b|approve|approval`
const DECISION_WORD_PATTERN = new RegExp(DECISION_WORDS, 'iu')
// A row that waits on the person: a decision of theirs or an action — unless the row says nothing waits.
const PENDING_ROW_PATTERN = new RegExp(`${DECISION_WORDS}|操作`, 'iu')
const NO_WAIT_PATTERN = /不要|なし|済み|\bnone\b|\bnot needed\b|\bdone\b/iu
const NUMBER_PATTERN = /\d+/gu

// What the stop knows of the session's work, read by the close checks. `is_pending` — a background task
// this session launched has not finished, or its completion notice is undelivered, so a next-step line
// saying nothing is left is false. `requires_agent` — false while a subagent delegated since the
// person's last prompt is out: the agent line is then written only when something changed.
// `is_notice_turn` — a task notification or subagent hand-back opened the turn, whose reply lays out no
// decision table (`is_table_owed`).
interface CloseFacts {
	is_pending: boolean
	requires_agent: boolean
	is_notice_turn: boolean
}

const SETTLED: CloseFacts = { is_pending: false, requires_agent: true, is_notice_turn: false }

type CloseKind = 'delegated' | 'pending' | 'settled'

const JA_CLOSE_FORMS: Record<CloseKind, string> = {
	delegated: JA_DELEGATED_CLOSE,
	pending: JA_PENDING_CLOSE,
	settled: JA_CLOSE,
}
const EN_CLOSE_FORMS: Record<CloseKind, string> = {
	delegated: EN_DELEGATED_CLOSE,
	pending: EN_PENDING_CLOSE,
	settled: EN_CLOSE,
}

function is_next(line: string): boolean {
	return NEXT_LABEL.test(stop_decision.bare_line(line))
}

function is_agent(line: string): boolean {
	return AGENT_LABEL.test(stop_decision.bare_line(line))
}

// A next-step line whose value says nothing is left in the session.
function is_nothing_left(line: string): boolean {
	if (!is_next(line)) return false
	const value = stop_decision.bare_line(stop_decision.bare_line(line).replace(NEXT_LABEL, ''))

	return NONE_VALUE.test(value) || NOTHING_LEFT_CLAIM.test(value)
}

// The close paragraph holds the next-step line, and the agent line unless `requires_agent` is false.
function has_close(paragraph: ReadonlyArray<string>, requires_agent: boolean): boolean {
	if (paragraph.every((line) => !is_next(line))) return false

	return !requires_agent || paragraph.some((line) => is_agent(line))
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

	return paragraphs.slice(0, -1).some((paragraph) => paragraph.some((line) => is_next(line)))
}

function is_short_line(text: string): boolean {
	if (text.includes('\n')) return false

	return (text.match(COUNTED_PATTERN)?.length ?? 0) <= QUIET_NOTICE_LIMIT
}

// One pending decision under the close lines: a short list item — no table row, code fence or prose.
function is_decision_item(line: string): boolean {
	return DECISION_ITEM_PATTERN.test(line) && is_short_line(line)
}

function is_quiet_line(line: string): boolean {
	if (is_decision_item(line)) return true

	return is_short_line(line) && (is_next(line) || is_agent(line))
}

// A nothing-left claim anywhere in the reply, or a next-step line whose value says nothing is left;
// the agent-instructions line saying none is not one.
function claims_nothing_left(message: string): boolean {
	if (NOTHING_LEFT_CLAIM.test(message)) return true

	return message.split('\n').some((line) => is_nothing_left(line))
}

// The no-news reply: the close lines (the agent line only when `requires_agent`), short each, with any
// pending user decisions listed under them, one short list item each — the whole reply is bounded, so
// a table, code block, long list or prose is not it.
function is_quiet_form(text: string, requires_agent: boolean): boolean {
	const lines = text.split('\n')

	return has_close(lines, requires_agent) && lines.every((line) => is_quiet_line(line))
}

// **A no-news reply to an automated notice is its close alone**: the reply that notice follows already
// gave the standing notes, so the numbered-row check does not apply to it. `is_notice_turn` is
// `last_prompt.is_notice_turn` — false on a turn the person opened, which keeps every rule. A
// nothing-left claim anywhere in it, or a next-step line saying none, while work is pending
// (`facts.is_pending`) is still checked (joshuafolkken/kit#9004).
function is_quiet_notice(message: string, is_notice_turn: boolean, facts: CloseFacts): boolean {
	if (!is_notice_turn || (facts.is_pending && claims_nothing_left(message))) return false

	return is_quiet_form(message.trim(), facts.requires_agent)
}

// `prompt` is the person's last prompt — `undefined` when it could not be read, and then nothing is
// refused. A code-block-only reply is a fixed output; a `Recommended:` line is the next step itself.
function is_checked(message: string, prompt: string | undefined): boolean {
	return prompt !== undefined && stop_decision.decision_of(message) === undefined
}

function is_open(message: string, prompt: string | undefined, requires_agent = true): boolean {
	if (!is_checked(message, prompt)) return false
	const paragraph = last_paragraph(message)

	return paragraph.length > 0 && !has_close(paragraph, requires_agent)
}

// A close line naming a decision of the person's that still waits; the agent line is not one.
function is_listed_decision(line: string): boolean {
	if (is_agent(line) || NO_WAIT_PATTERN.test(line)) return false

	return DECISION_WORD_PATTERN.test(line)
}

// The list under the close's next-step line names a decision waiting on the person. The next-step line
// itself is the agent's own step (a next step naming the recommended option), so it is not read.
function lists_decision(paragraph: ReadonlyArray<string>): boolean {
	const start = paragraph.findIndex((line) => is_next(line))

	return start !== -1 && paragraph.slice(start + 1).some((line) => is_listed_decision(line))
}

// The lines listed under the close's next-step line — the pending items it names
// (`answered-decision.ts`).
function close_items(message: string): ReadonlyArray<string> {
	const paragraph = last_paragraph(message)
	const start = paragraph.findIndex((line) => is_next(line))

	return start === -1 ? [] : paragraph.slice(start + 1).filter((line) => !is_agent(line))
}

// Why a label the close lists as waiting on the person is not a row of a full decision table — a table
// whose header names every `DECISION_COLUMNS` column — or undefined when it is one.
function label_gap(tables: Array<Array<string>>, label: string): string | undefined {
	const holding = tables.filter((table) => decision_table.row_labels(table).includes(label))
	if (holding.some((table) => decision_table.missing_columns(table).length === 0)) return undefined
	const [table] = holding

	return table === undefined
		? `${label} (no table row)`
		: `${label} (its table lacks ${decision_table.missing_columns(table).join('｜')})`
}

// The labels (`D4`, `F1`) the close lists as waiting on the person that no full decision table shows,
// each with why (`label_gap`). The progress report's 3-column "undecided" table is not one: an answer
// of the person's is asked in the decision table (`report-format.md`, the no-filing progress report).
function label_gaps(message: string): ReadonlyArray<string> {
	const tables = decision_table.tables_of(message)
	const labels = close_items(message)
		.filter((line) => is_listed_decision(line))
		.flatMap((line) => decision_table.labels_in(line))

	return [...new Set(labels)].flatMap((label) => label_gap(tables, label) ?? [])
}

function is_table_checked(message: string, prompt: string | undefined, facts: CloseFacts): boolean {
	if (facts.is_notice_turn || !is_checked(message, prompt)) return false

	return lists_decision(last_paragraph(message))
}

// joshuafolkken/kit#9803: on a turn the person opened, a close listing a decision needs a decision
// table — any table of the reply with the recommendation column, the operational one included — and
// each label it lists a row of a table with every decision column (`label_gaps`). No earlier
// reply is read.
function is_table_owed(message: string, prompt: string | undefined, facts: CloseFacts): boolean {
	if (!is_table_checked(message, prompt, facts)) return false
	if (label_gaps(message).length > 0) return true

	return !decision_table.has_column_table(message, decision_table.DECISION_COLUMN)
}

// `is_pending` as in `CloseFacts`.
function is_premature(message: string, prompt: string | undefined, is_pending: boolean): boolean {
	if (!is_pending || !is_checked(message, prompt)) return false

	return last_paragraph(message).some((line) => is_nothing_left(line))
}

function next_label(lang: string): string {
	return session_language.is_japanese(lang) ? JA_NEXT_LABEL : EN_NEXT_LABEL
}

function agent_label(lang: string): string {
	return session_language.is_japanese(lang) ? JA_AGENT_LABEL : EN_AGENT_LABEL
}

function none_word(lang: string): string {
	return session_language.is_japanese(lang) ? JA_NONE : EN_NONE
}

// `is_waiting` — the turn a notice opened while a subagent delegated since the person's last prompt has
// not returned. A reply other than its short close lines — the next-step line, the agent line only when
// something changed — with the pending user decisions' labels listed under them, is sent back; the
// rewrite repeats nothing already shown — the decision table goes on the reply to the user's next message.
function waiting_reason(
	message: string,
	prompt: string | undefined,
	is_waiting: boolean,
	lang: string,
): string | undefined {
	const is_held = is_waiting && is_checked(message, prompt)
	if (!is_held || is_quiet_form(message.trim(), false)) return undefined
	const label = next_label(lang)

	return `${WAITING_OPENING}. Your reply is already shown: send only \`${label}\` naming the wait, \`${agent_label(lang)}\` above it only on a new gap or held change; pending decisions: labels below \`${label}\`, no table — do not repeat your previous reply: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function next_form(lang: string): string {
	return session_language.is_japanese(lang) ? JA_NEXT : EN_NEXT
}

// joshuafolkken/kit#9004: while work is pending the nothing-left value is false, so it is not offered.
// While a delegated subagent is out the agent line is asked for only when something changed.
function close_kind(facts: CloseFacts): CloseKind {
	if (!facts.requires_agent) return 'delegated'

	return facts.is_pending ? 'pending' : 'settled'
}

function close_form(lang: string, facts: CloseFacts): string {
	const forms = session_language.is_japanese(lang) ? JA_CLOSE_FORMS : EN_CLOSE_FORMS

	return forms[close_kind(facts)]
}

function close_note(lang: string, facts: CloseFacts = SETTLED): string {
	return ` End its last paragraph with ${close_form(lang, facts)}.`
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
		paragraph.findIndex((line) => is_next(line)),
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
	return `${OMITTED_OPENING}.${omission_note(omitted, lang)} ${CLOSE_ONLY}: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function table_request(): string {
	const column = decision_table.DECISION_COLUMN

	return `Send the table (${decision_table.DECISION_COLUMNS.join('｜')}; the column is ${column}（運用） when every row is an approval or whether to start; a design row goes to design-consultant first)`
}

// The labels the close lists with no row in a table of every decision column (`label_gaps`); empty
// when every listed label has one.
function gap_note(gaps: ReadonlyArray<string>): string {
	return gaps.length === 0 ? '' : ` Not a row of a decision table: ${gaps.join(', ')}.`
}

function build_table_reason(gaps: ReadonlyArray<string> = []): string {
	return `${TABLE_OPENING}.${gap_note(gaps)} ${table_request()}, then the close paragraph — repeat nothing else: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function checked_omissions(message: string, prompt: string | undefined): ReadonlyArray<string> {
	return is_checked(message, prompt) ? omitted_rows(message) : []
}

// The instruction the over-long refusal carries too, so one rewrite fixes both; empty for a closed reply.
function note_of(
	message: string,
	prompt: string | undefined,
	lang: string,
	facts: CloseFacts,
): string {
	if (is_open(message, prompt, facts.requires_agent)) return close_note(lang, facts)
	if (is_premature(message, prompt, facts.is_pending)) return pending_note(lang)
	const omitted = checked_omissions(message, prompt)
	if (omitted.length > 0) return omission_note(omitted, lang)

	return is_table_owed(message, prompt, facts)
		? `${gap_note(label_gaps(message))} ${table_request()} above the close paragraph.`
		: ''
}

// The refusal carries the section itself, so the repair needs no read. The rest of the reply was
// already shown, so the repair is the close paragraph alone.
function build_reason(
	lang: string,
	facts: CloseFacts = SETTLED,
	root?: string,
	is_close_buried = false,
): string {
	const buried = is_close_buried ? BURIED_NOTE : ''
	const head = `${REASON_OPENING}.${buried} ${CLOSE_ONLY}, ending with ${close_form(lang, facts)} — do not repeat your previous reply.`
	const body = concise_reply.section_text(root)

	return body === undefined ? head : `${head}\n\n${body}`
}

function build_pending_reason(lang: string): string {
	return `${PENDING_OPENING}.${pending_note(lang)} The next step is \`${next_label(lang)} ${none_word(lang)}\` only when no promise, task or deferral is left: \`prompts/collaboration-workflow/principles.md\` → "${SECTION}".`
}

function reason_of(
	message: string,
	prompt: string | undefined,
	lang: string,
	facts: CloseFacts,
): string | undefined {
	if (is_open(message, prompt, facts.requires_agent)) {
		return build_reason(lang, facts, undefined, is_buried(message))
	}

	if (is_premature(message, prompt, facts.is_pending)) return build_pending_reason(lang)
	const omitted = checked_omissions(message, prompt)
	if (omitted.length > 0) return build_omission_reason(omitted, lang)

	return is_table_owed(message, prompt, facts) ? build_table_reason(label_gaps(message)) : undefined
}

const ROW: MeasuredRule = {
	id: 'reply-close',
	reason: REASON_OPENING,
	// The opening before the agent-instructions line joined the close, so earlier refusals still count.
	former_reasons: ["⛔ reply close: your reply's last paragraph has no close line"],
	stop_reasons: [PENDING_OPENING, WAITING_OPENING, OMITTED_OPENING, TABLE_OPENING],
	about: {
		title: 'Reply close',
		topic: `\`principles.md\` → "${SECTION}"`,
		entry: 'pnpm josh stop:guard',
		fires:
			'a reply whose last paragraph lacks a `次の一手:` / `Next:` line, or an `エージェント指示:` / `Agent instructions:` line once no subagent delegated since the person’s last prompt is out, or whose `次の一手:` / `Next:` value says nothing is left (`なし` / `none`, or a nothing-left wording) while a background task (command, subagent or undelivered completion notice) is pending, or a reply with a numbered list or table row naming a recommendation or a decision (`推奨` / `判断` / `承認` / recommend / decision / approve) whose number its close paragraph does not cite, or a reply on a turn the person opened whose close, in the list under its `次の一手:` / `Next:` line, names a recommendation, decision or approval still waiting while no table of the reply has a `推奨と理由` column or a label it lists (`D4`) is no row of a table naming every decision column (番号｜何の話か｜今の状態｜選択肢｜推奨と理由｜選んだ場合の作業 — a `推奨の扱いと理由` header is not one), or a reply other than its close lines (`次の一手:`, `エージェント指示:` optional) of at most `QUIET_NOTICE_LIMIT` letters each (a list of pending decision labels under them allowed, no table) on a turn a notice opened while a subagent delegated since the person’s last prompt has not returned. Blocks the stop',
		quiet:
			'a `次の一手:` / `Next:` line followed by a list in the same paragraph (every decision pending on the user listed by its label, its content in a table above — every numbered row of the reply that waits on the user cited by its number), a close naming a decision in a reply with a `推奨と理由` / `推奨と理由（運用）` column table, each label it lists a row of a table naming every decision column, a recommendation on the `次の一手:` / `Next:` line itself, a reply with a `Recommended:` decision, a reply that is only a code block (a fixed output), a held stop with no decision (its own refusal asks for the close), a close without the `エージェント指示:` line while a subagent delegated since the person’s last prompt is out (written then only when something changed), a numbered row left off the close of a reply that is only the close lines of at most `QUIET_NOTICE_LIMIT` letters each, with any pending decision labels listed under them and no table, on a turn a task notification or subagent hand-back opened (unless it says nothing is left while a background task is pending), no prompt of the person’s within `prompt_reach` of the transcript, or an unattended session (headless, a lane child, the backlogrun parent)',
	},
}

const reply_close = {
	BURIED_NOTE,
	JA_AGENT_LABEL,
	JA_NEXT_LABEL,
	NO_WAIT_PATTERN,
	OMITTED_OPENING,
	PENDING_OPENING,
	QUIET_NOTICE_LIMIT,
	REASON_OPENING,
	ROW,
	SETTLED,
	TABLE_OPENING,
	WAITING_OPENING,
	build_omission_reason,
	build_pending_reason,
	build_reason,
	build_table_reason,
	close_items,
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
export type { CloseFacts }
