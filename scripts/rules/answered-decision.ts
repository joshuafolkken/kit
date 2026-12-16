import { decision_table } from './decision-table'
import { design_stop } from './design-consultation'
import { last_prompt } from './last-prompt'
import { reply_close } from './reply-close'
import { stop_decision } from './stop-decision'
import { unasked_filing } from './unasked-filing'

// A reply re-asks a decision the person already answered this session (joshuafolkken/kit#9845: the
// person answered "D1: file it" and the next reply listed D1 again for confirmation) — sent back at the
// stop.
//
// **The narrowest reliable form: the item label.** A decision is asked under a short label (`D1`, `E2`)
// in a `DECISION_COLUMN` table. A label counts as answered when a prompt of the person's names it, in a
// clause that is no question, request or deferral, after a table showing it. A reply listing it again — a table row's label,
// or a label under its next-step line — is refused with the answer. A later table showing the label
// again starts it over, so a label reused for a new decision is refused once at most. Only the hook's
// tail is read: an answer further back is out of sight, an accepted limit.

const { labels_in } = decision_table
const LABEL_CELL = /^[A-Z]\d{1,3}$/u
const CLAUSE_BREAK = /(?<=[。．！!？?])|\n/u
// A clause asking about the item, or putting it off, names the label without answering it.
const NOT_AN_ANSWER = /詳しく|説明|教えて|保留|後で|あとで|\b(?:explain|later|defer|hold)\b/iu

const OPENING =
	'⛔ answered decision: your reply asks again for a decision the person already answered'

interface AnsweredDecision {
	label: string
	answer: string
}

interface Ledger {
	shown: Set<string>
	answered: Map<string, string>
}

// The labels of the text's `DECISION_COLUMN` table rows.
function table_labels(text: string): ReadonlyArray<string> {
	return decision_table
		.tables_of(text)
		.flatMap((table) => decision_table.column_pairs(table, decision_table.DECISION_COLUMN))
		.map(([label]) => label)
		.filter((label) => LABEL_CELL.test(label))
}

// The labels the reply lists as waiting: its table rows and the items under its next-step line, an item
// saying nothing waits excluded.
function listed_labels(message: string): ReadonlyArray<string> {
	const items = reply_close
		.close_items(message)
		.filter((line) => !reply_close.NO_WAIT_PATTERN.test(line))
		.flatMap((line) => labels_in(line))

	return [...new Set([...table_labels(message), ...items])]
}

function is_answer(clause: string): boolean {
	return clause !== '' && !stop_decision.is_question(clause) && !NOT_AN_ANSWER.test(clause)
}

// The clauses of the person's own words that answer: no question, request or deferral, quotes removed.
function answer_clauses(prompt: string): ReadonlyArray<string> {
	return unasked_filing
		.own_words(prompt)
		.split(CLAUSE_BREAK)
		.map((clause) => clause.trim())
		.filter((clause) => is_answer(clause))
}

function record_prompt(ledger: Ledger, prompt: string): void {
	for (const clause of answer_clauses(prompt)) {
		const named = labels_in(clause).filter((label) => ledger.shown.has(label))

		for (const label of named) ledger.answered.set(label, clause)
	}
}

function record_reply(ledger: Ledger, line: string): void {
	const shown = table_labels(design_stop.assistant_text(line).join('\n'))

	for (const label of shown) {
		ledger.shown.add(label)
		ledger.answered.delete(label)
	}
}

// A Stop-hook send-back is the hook speaking, not the person.
function record_line(ledger: Ledger, line: string): void {
	if (last_prompt.is_send_back(line)) return
	const prompt = last_prompt.person_prompt(line)

	if (prompt === undefined) record_reply(ledger, line)
	else record_prompt(ledger, prompt)
}

// The transcript up to the line that opened this turn, that line included: the reply this stop checks,
// and anything else this turn wrote, shows nothing yet.
function lines_before_reply(tail: string): ReadonlyArray<string> {
	const turn = last_prompt.person_turn(tail)
	const prior = tail.slice(0, tail.length - turn.length)
	const opener = turn.split('\n', 1)[0] ?? ''

	return [...prior.split('\n'), opener]
}

function answered_of(tail: string): ReadonlyMap<string, string> {
	const ledger: Ledger = { shown: new Set(), answered: new Map() }

	for (const line of lines_before_reply(tail)) record_line(ledger, line)

	return ledger.answered
}

// The decisions the reply lists that the person already answered, each with the answer.
function repeated_asks(message: string, tail: string): ReadonlyArray<AnsweredDecision> {
	const answered = answered_of(tail)

	return listed_labels(message)
		.filter((label) => answered.has(label))
		.map((label) => ({ label, answer: answered.get(label) ?? '' }))
}

function build_reason(asks: ReadonlyArray<AnsweredDecision>): string {
	const answers = asks.map(({ label, answer }) => `${label}: 「${answer}」`).join(', ')

	return `${OPENING} this session — ${answers}. Act on that answer and do not list it again; a new decision under a reused label takes a new label. Reply with one line saying what you did with it, then the close paragraph — do not repeat your previous reply: \`prompts/collaboration-workflow/measurement.md\` → "loop-cost".`
}

const answered_decision = { OPENING, build_reason, repeated_asks }

export type { AnsweredDecision }
export { answered_decision }
