import { agent_headless } from '#scripts/agent/agent-headless'
import { git_common_directory } from '#scripts/git/git-common-directory'
import type { HookContext } from '#scripts/hooks/hook-context'
import type { GuardRun } from '#scripts/josh/hook-decision'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { json_value } from '#scripts/lib/json-value'
import { run_carry } from '#scripts/run/carry/run-carry'
import { run_headless } from '#scripts/run/headless/run-headless'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_reported_failure } from '#scripts/time-runtime/time-reported-failure'
import { z } from 'zod'
import { bash_triggers } from './bash-triggers'
import { codex_prompt } from './codex-prompt'
import { decision_table } from './decision-table'
import { last_prompt } from './last-prompt'
import { no_filing_declared } from './no-filing-declared'
import { own_words as words_of } from './own-words'
import { shell_segments } from './shell-segments'
import { turn_filings } from './turn-filings'

// The `unasked-filing` row of `delivered-rules.ts` (joshuafolkken/kit#7293). An interactive session
// files only on the person's instruction; an unattended run files without asking
// (`observation-filing.md`). The rule lived in a document read only once an observation turned up, so a
// consultation session that found a defect ran `issue:file` unasked — so the filing itself is refused
// when no prompt of the person's asks for it.
//
// **Unattended is read from the launch, never from the prompt.** Every session kit starts carries
// `JOSH_AGENT_HEADLESS`; the headless `backlogrun` parent and its started children carry their own marks;
// a person's own session driving a `backlogrun` owns the live carry record. None of them is gated.
//
// **The instruction is the person's last prompt**, not the prompt that opened this turn: a subagent's
// hand-back or a task notice opens a turn the person asked for earlier (`last_prompt.person_prompt`).
// An earlier prompt counts only with a filing instruction no newer prompt revokes and no filing since
// has used up (`stands_in`, `REVOKES`).

// A typed run command: its procedure files (a split, a prerequisite, an upstream interrupt, a `new`
// form) and stops what it started itself (`unordered-stop.ts`).
const RUN_COMMAND = /^\/?(?:kickoff|fullrun|halfrun|prrun|backlogrun)\b/iu
const FILING_WORDS: ReadonlyArray<RegExp> = [
	/起票/u,
	/issue\s*[に化]/iu,
	/\bfile (?:an? |the |this |these )?(?:issues?|it|them)\b/iu,
	RUN_COMMAND,
	// `josh role:rules` prints a refusal-text fix to file per repeated rule, and a regeneration to file
	// when the role files are stale (joshuafolkken/kit#9871); asking for that run, by its name or its
	// purpose, asks for those filings.
	/\brole:rules\b/iu,
	/差し戻し.{0,8}?直/u,
]

// A phrase that declines filing ("fix it without filing") is removed before FILING_WORDS is read,
// so a positive instruction beside it still counts ("don't file A, file an issue for B").
const NO_FILING_PHRASES: ReadonlyArray<RegExp> = [
	/起票(?:は)?(?:せず|しないで|なしで|なしに)/gu,
	/issue\s*に(?:せず|しないで)/giu,
	/\b(?:without|no|skip) filing\b/giu,
	/\b(?:don['’]t|do not|never) file\b/giu,
]

// **A standing finish-and-file instruction** (finish, then file) holds across the requests the person
// adds after it: each added one is finished, then everything is finished and filed
// (`observation-filing.md`). As the newest prompt it is used up by one filing, where a one-shot filing
// word (file this one, a run command) is not. Read per sentence after NO_FILING_PHRASES are removed, and only in
// the imperative ("finish, then file"; "once done, file"): a past-tense mention, a question or a
// consultation names the instruction without giving it — a question needs no mark: a sentence ending
// in a question or permission form ("may I?", "is that OK?") asks too. One filing uses it up
// (`stands_in`).
const STANDING = /(?:仕上げ|終わ)[^。?？\n]{0,20}?起票(?:して(?![たる])|すること)/u
const NOT_IMPERATIVE =
	/[?？]|どう(?:思|かな|です|だろう)|ますか(?!ら)|ですか(?!ら)|でしょうか|べきか|もいい/u
const QUESTION_END = /(?:か[なね]?|っけ|いい(?:です)?)\s*$/u
const COMMA = /[、，,]/u
const SENTENCE_END = /[。．.!！\n]/u
// A stop word whose object or subject is the filing or the finish ends it, and so does a newer no-filing
// declaration (`no-filing-declared.ts`). The adverbial "fix it without filing" asks for no-filing work
// and is no revoke, nor is a stop word aimed elsewhere ("stop the server"). An affirmative filing word
// left beside it wins (`is_revoked`).
const REVOKES: ReadonlyArray<RegExp> = [
	/(?:起票|仕上げ)(?:するの|すること)?[はもを]?(?:やめ|止め|中止|キャンセル|取り消|不要)/gu,
	/(?:起票|仕上げ)[はもを]?しないで(?:ください|下さい|おいて|おく|ね|よ)*\s*(?=[。．.!?！？\n]|$)/gu,
	/\b(?:don['’]t|do not) file\b/giu,
	/\bcancel the filing\b/giu,
]

// No-filing work defers tests and the gate to the finish; these words ask for them now
// (`no-filing.md` → "finish").
const TESTS_NOW: ReadonlyArray<RegExp> = [
	/テスト\s*[とも・、]\s*(?:gate|ゲート)\s*も/iu,
	/\btests and (?:the )?gate (?:too|now|as well)\b/iu,
]
// A clause that names them only to put them off or decline them.
const DEFERRAL =
	/ない|不要|後回し|後で|せず|なし|\b(?:don['’]t|do not|never|skip|without|later)\b/iu
const CLAUSE_END = /[。．.!?！？\n]/u

// A short yes to the model's own proposal is the confirmation the refusal asks for.
const AFFIRMATIVE = /^(?:はい|うん|お願い|どうぞ|進めて|yes|ok|okay|sure|please do|go ahead)/iu
const SHORT_REPLY = 40
// The reply must ask to file, not merely mention an issue ("No issues found; shall I commit?").
const PROPOSALS: ReadonlyArray<RegExp> = [
	/起票(?:しますか|しましょうか|してよい|して良い|してもよい)/u,
	/issue\s*に(?:しますか|しましょうか)/iu,
	/\b(?:shall|should) I file\b/iu,
	/\bfile (?:an? |this as an? |it as an? )?issues?\?/iu,
]

const ASSISTANT_LINE_SCHEMA = z.object({
	type: z.literal('assistant'),
	message: z.object({ content: z.unknown() }),
})

// `--check` validates and `--publish` finishes Issues already filed — neither creates one.
const NO_CREATE_FLAG = /\s--(?:check|publish)\b/u
// A quoted argument (a title) never carries the flag, whatever it spells.
const QUOTED = /"[^"]*"|'[^']*'/gu

const UNASKED_FILING_REASON =
	'⛔ unasked filing: file only on the person’s instruction (「起票」, “file an issue”, ' +
	'`kickoff new`, or a decision-table answer such as `46 a` / 「推奨」 picking work that files). ' +
	'Propose it; once confirmed, hand it to ' +
	'`pnpm josh run:handoff kickoff new --brief-file <path>`, `<path>` from `run:handoff brief-path`. ' +
	'Fires on every call (`.claude/skills/workflow-commands/observation-filing.md`).'

// The person's own words — quotes, code spans and fenced blocks removed (`own-words.ts`).
const own_words = words_of.of
// The same words NFKC-normalized — what the declaration hook records on, so a full-width declaration
// that is recorded also revokes (`no-filing-declaration.ts`).
const normalized_words = words_of.normalized

function without_no_filing(text: string): string {
	let rest = text
	for (const pattern of NO_FILING_PHRASES) rest = rest.replaceAll(pattern, ' ')

	return rest.trim()
}

// The person's own words decline filing — the reading a no-filing run takes its instruction from.
function is_no_filing(prompt: string): boolean {
	const words = normalized_words(prompt)

	return without_no_filing(words) !== words
}

// A no-filing phrase declines the filing, not the tests, so its negation is no deferral.
function is_tests_now_clause(clause: string): boolean {
	const is_asked_now = TESTS_NOW.some((pattern) => pattern.test(clause))

	return is_asked_now && !DEFERRAL.test(without_no_filing(clause))
}

// The person's own words ask for the tests and the gate now — the one reading that lifts a no-filing
// run's deferral. Read per clause, so a refusal elsewhere in the prompt does not cancel the request.
function is_tests_now(prompt: string): boolean {
	return own_words(prompt)
		.split(CLAUSE_END)
		.some((clause) => is_tests_now_clause(clause))
}

// The person's prompt is a run command (`fullrun #N`, `backlogrun`, …).
function is_run_command(prompt: string): boolean {
	return RUN_COMMAND.test(own_words(prompt))
}

function has_filing_word(words: string): boolean {
	const rest = without_no_filing(words)

	return FILING_WORDS.some((pattern) => pattern.test(rest))
}

function is_instructed(prompt: string): boolean {
	return has_filing_word(own_words(prompt))
}

function reply_text(line: string): string {
	const parsed = ASSISTANT_LINE_SCHEMA.safeParse(
		json_value.parse_or_undefined(codex_prompt.normalize(line)),
	)

	return parsed.success ? time_reported_failure.result_text(parsed.data.message.content) : ''
}

// A prompt line the person wrote — not a skill body or a hand-back the harness wrote on a prompt line.
function is_person_line(line: string): boolean {
	return last_prompt.person_prompt(line) !== undefined
}

// The model's last words before the person's last prompt — where the proposal a yes confirms sits.
function reply_before_prompt(tail: string): string {
	const lines = tail.split('\n')
	const prompt_at = lines.findLastIndex((line) => is_person_line(line))
	const replies = lines.slice(0, Math.max(prompt_at, 0)).map((line) => reply_text(line))

	return replies.findLast((text) => text !== '') ?? ''
}

function is_confirmed(prompt: string, tail: string): boolean {
	const trimmed = prompt.trim()
	if (trimmed.length > SHORT_REPLY || !AFFIRMATIVE.test(trimmed)) return false
	const reply = reply_before_prompt(tail)

	return PROPOSALS.some((pattern) => pattern.test(reply))
}

// joshuafolkken/kit#9845: `run:handoff <keyword> new` files through the child it starts, so it is a
// filing too — the consultation main line handed one off on a prompt that asked for no filing.
const HANDOFF_NAMES: ReadonlySet<string> = new Set(['run:handoff'])
const NEW_WORD = /(?:^|\s)new(?=\s|$)/u

function is_handoff_new(segment: string): boolean {
	if (!shell_segments.is_josh_command(segment, HANDOFF_NAMES)) return false

	return NEW_WORD.test(segment.replaceAll(QUOTED, ''))
}

function is_writing_segment(segment: string): boolean {
	if (is_handoff_new(segment)) return true
	if (!bash_triggers.is_issue_filing_segment(segment)) return false

	return !NO_CREATE_FLAG.test(segment.replaceAll(QUOTED, ''))
}

// `--check` and `--publish` create nothing, so only a filing that writes is gated — read per segment,
// so a checked or publishing call chained before a real filing does not let the real one through.
function is_writing_filing(command: string): boolean {
	return shell_segments.segments_of(command).some((segment) => is_writing_segment(segment))
}

function without_revokes(words: string): string {
	let rest = no_filing_declared.without_declared(words)
	for (const pattern of REVOKES) rest = rest.replaceAll(pattern, ' ')

	return rest
}

// The person's own words revoke a standing finish-and-file instruction — unless a filing word is left
// once the revoke is removed (finish is not needed, file it now).
function is_revoked(prompt: string): boolean {
	const words = normalized_words(prompt)
	const rest = without_revokes(words)

	return rest !== words && !has_filing_word(rest)
}

// The clause the instruction stands in: from its start to the next comma, so a clause after it
// ("…file it, one is enough") is not read as the instruction's own ending.
function clause_of(from: string, length: number): string {
	const close = from.slice(length).search(COMMA)

	return close === -1 ? from : from.slice(0, length + close)
}

// Read from the instruction's start, so a question asked before it ("can you fix this? then file")
// does not take it back. A question mark or a consultation anywhere after the start (`NOT_IMPERATIVE`)
// makes it a question; the sentence-final forms (`QUESTION_END`) are read on its own clause only.
function is_standing_sentence(sentence: string): boolean {
	const match = STANDING.exec(sentence)
	if (match === null) return false
	const from = sentence.slice(match.index)
	if (NOT_IMPERATIVE.test(from)) return false

	return !QUESTION_END.test(clause_of(from, match[0].length))
}

function is_standing(prompt: string): boolean {
	return without_no_filing(normalized_words(prompt))
		.split(SENTENCE_END)
		.some((sentence) => is_standing_sentence(sentence))
}

function prompt_of(line: string): string {
	return last_prompt.person_prompt(line) ?? ''
}

// joshuafolkken/kit#10010: a one-shot filing word ("20 file", sent mid-turn or not) carries to a later
// unrelated prompt as an instruction, unless it is asked as a question or mentions a past filing.
const PAST_FILING = /起票(?:し(?:た|てた|ました)|済み?)(?![いら])/u
const NOT_CARRIED: ReadonlyArray<RegExp> = [NOT_IMPERATIVE, QUESTION_END, PAST_FILING]

function is_carried_instruction(prompt: string): boolean {
	const words = own_words(prompt)
	if (NOT_CARRIED.some((pattern) => pattern.test(words))) return false

	return is_instructed(prompt)
}

function is_decisive(line: string): boolean {
	const prompt = prompt_of(line)

	return is_revoked(prompt) || is_standing(prompt) || is_carried_instruction(prompt)
}

// The newest prompt that instructs, stands or revokes decides: an instruction holds across the requests
// added after it, until a revoke newer than it or the first filing after it, which files every open
// item at once. A filing still in hand, or one that failed, does not use it up.
function stands_in(text: string): boolean {
	const lines = text.split('\n')
	const at = lines.findLastIndex((line) => is_decisive(line))
	if (at === -1 || is_revoked(prompt_of(lines[at] ?? ''))) return false
	const since = lines.slice(at + 1).join('\n')

	return turn_filings.settled_count(since, is_writing_filing) === 0
}

// joshuafolkken/kit#9954: an answer to the reply's decision table (`46 a`, the recommendation) asks for
// filing when the work cell of an option it picks carries the fixed filing mark (joshuafolkken/kit#10004,
// `report-format.md`, the awaiting-answer table). A question about the table asks nothing, and a cell
// without the mark does not file — it fails closed. The cell is NFKC-normalized first, so a full-width
// colon still reads as the mark.
const FILING_MARK = /起票:[ \t]*あり/u

function is_filing_work(cell: string): boolean {
	return FILING_MARK.test(cell.normalize('NFKC'))
}

function is_table_answer(prompt: string, text: string): boolean {
	const words = own_words(prompt)
	if (NOT_IMPERATIVE.test(words)) return false
	const work = decision_table.chosen_work(reply_before_prompt(text), words)

	return work.some((cell) => is_filing_work(cell))
}

// A standing instruction is read by `stands_in` even when it is the newest prompt, so one filing uses
// it up there too.
function is_newest_asked(prompt: string, text: string): boolean {
	if (is_revoked(prompt) || is_standing(prompt)) return false

	return is_instructed(prompt) || is_confirmed(prompt, text) || is_table_answer(prompt, text)
}

// The person's last prompt asks for filing, or says yes to a proposed Issue — the stand-down that lets
// an instructed filing through. A prompt a large read pushed off the tail is read further back
// (`last_prompt.prompt_reach`). In a transcript longer than that reach a prompt not found is unknown,
// and the filing passes as `unordered-stop` passes — a long run's lawful filing is not stopped for a
// prompt out of sight; in one the read covers whole, no prompt of the person's is no ask. Failing that,
// an unrevoked standing finish-and-file instruction in an earlier prompt stands down, read across the
// session's reach (`last_prompt.session_reach`), not the tail `prompt_reach` stops at.
function is_asked(tail: string, _call: GuardedCall, run: GuardRun): boolean {
	const text = last_prompt.prompt_reach(tail, run.transcript)
	const prompt = last_prompt.person_prompt(text)
	if (prompt === undefined) return last_prompt.is_beyond_reach(run.transcript)
	if (is_newest_asked(prompt, text)) return true

	return stands_in(last_prompt.session_reach(tail, run.transcript))
}

function is_run_parent(context: HookContext): boolean {
	const repository = git_common_directory.repository(context.cwd)
	if (repository === undefined) return false
	const read = run_carry.read_carry(run_carry.carry_path(repository))

	return run_headless.driven_here(read, context.ancestry) !== undefined
}

function is_unattended(context: HookContext): boolean {
	const { env } = context
	if (agent_headless.is_headless(env) || run_headless.is_headless(env)) return true

	return lane_child_marker.marked_issue(env) !== undefined || is_run_parent(context)
}

// The command is read first, so a call that files nothing never reads the carry record.
function is_unasked_filing(call: GuardedCall, context: HookContext): boolean {
	if (!bash_triggers.on_bash_command(is_writing_filing)(call)) return false

	return !is_unattended(context)
}

// `decide` returns true so it refuses every occurrence; an instructed prompt stands it down first.
const ROW = {
	id: 'unasked-filing',
	is_trigger: is_unasked_filing,
	reason: UNASKED_FILING_REASON,
	already_satisfied: is_asked,
	decide: (): boolean => true,
	about: {
		title: 'Unasked filing',
		brief:
			'`pnpm josh issue:file` / `run:handoff … new` the person did not ask for → propose it; file once they confirm',
		topic: '`.claude/skills/workflow-commands/observation-filing.md`',
		fires:
			'an interactive session’s `pnpm josh issue:file`, or `pnpm josh run:handoff <keyword> new`, when the person’s last prompt asks for no filing; it hands over propose-then-file. Every occurrence',
		quiet:
			'an unattended run (a kit-launched or headless session, a lane child, the `backlogrun` parent), `--check`, `--publish`, a `run:handoff` of a numbered Issue, a prompt that asks for filing, or an earlier unrevoked, unused filing instruction',
	},
}

const unasked_filing = {
	ROW,
	is_handoff_new,
	is_unasked_filing,
	is_unattended,
	is_run_command,
	is_no_filing,
	is_tests_now,
	own_words,
}

export { unasked_filing }
