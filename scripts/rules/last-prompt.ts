import { existsSync, readFileSync, statSync } from 'node:fs'
import { json_value } from '#scripts/lib/json-value'
import { time_reported_failure } from '#scripts/time-runtime/time-reported-failure'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { z } from 'zod'
import { codex_prompt } from './codex-prompt'
import { turn_filings } from './turn-filings'

// The person's prompts on a transcript tail — what the stop guard reads to tell a question it answers
// and the pause a recorded notify belongs to.
//
// **A prompt is `turn_filings`' prompt line, minus what the harness wrote there.** A skill's body is a
// `user` line with no tool result too, but it carries `isMeta`; a background task's completion notice
// and a subagent's hand-back carry an `origin` whose `kind` is not `human`. Each is the harness
// speaking, not the person, so only a line with no `origin` (an SDK prompt) or a `human` one is read.
// **A compaction summary is not a prompt either**: the harness writes it as a `user` line with neither
// mark, but with `isCompactSummary`, and the person's last prompt is then the last real one before it
// — the transcript keeps the lines before a compaction, so `prompt_reach` finds it there.

const NO_PROMPT = ''
const HUMAN_ORIGIN = 'human'
// The origins of an automated notice: a background task's completion notification and a subagent's
// hand-back. A skill body (`isMeta`) or a Codex harness line is not one.
const NOTICE_ORIGINS: ReadonlySet<string> = new Set(['task-notification', 'peer'])
// The tags those notices' text opens with, for a reader with no `origin` to go by: a `UserPromptSubmit`
// payload carries the text alone. A subagent's message or hand-back comes after a line of the
// harness's own, so the tag is looked for anywhere: a person's prompt that pastes one is not their own
// words either.
const NOTICE_TAGS: ReadonlyArray<string> = ['<task-notification>', '<agent-message ']
// How far back a prompt off the tail is looked for — a bound on one hook's read, not the whole of a
// long run's transcript, which grows past it (`transcript-tail.ts`; joshuafolkken/kit#7781). A call's
// prompt is looked for this far before the call's line, wherever that line is (`call_reach`).
const PROMPT_REACH_BYTES = 4_194_304

const PROMPT_LINE_SCHEMA = z.object({
	isMeta: z.boolean().nullish(),
	isCompactSummary: z.boolean().nullish(),
	timestamp: z.string().nullish(),
	origin: z.object({ kind: z.string().nullish() }).nullish(),
	message: z.object({ content: z.unknown() }),
})

const TIMED_LINE_SCHEMA = z.object({ timestamp: z.string() })

type PromptLine = z.infer<typeof PROMPT_LINE_SCHEMA>

function is_person(line: PromptLine): boolean {
	if (line.isMeta === true || line.isCompactSummary === true) return false

	return line.origin === null || line.origin === undefined || line.origin.kind === HUMAN_ORIGIN
}

const HUMAN_ORIGIN_SCHEMA = z.object({ kind: z.literal(HUMAN_ORIGIN) })
const QUEUED_ATTACHMENT_SCHEMA = z.object({
	type: z.literal('queued_command'),
	prompt: z.unknown(),
	origin: HUMAN_ORIGIN_SCHEMA,
})
const QUEUED_LINE_SCHEMA = z.object({
	type: z.literal('attachment'),
	timestamp: z.string().nullish(),
	attachment: QUEUED_ATTACHMENT_SCHEMA,
})

// A message the person sent mid-turn: the harness records it as an `attachment` line (`queued_command`,
// `origin.kind` `human`), not a `user` line. Read as the prompt line it is; a queued notice carries
// another origin and stays unread. It opens no turn (`turn_opener` reads `user` lines only).
function queued_prompt(line: string): string | undefined {
	const parsed = QUEUED_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(line))
	if (!parsed.success) return undefined
	const { timestamp, attachment } = parsed.data
	const message = { content: attachment.prompt }

	return JSON.stringify({ type: 'user', timestamp, message })
}

// The prompt line as the person wrote it, or `undefined` when the harness wrote it or it does not
// read as one.
function person_line(line: string): PromptLine | undefined {
	const normalized = queued_prompt(line) ?? codex_prompt.normalize(line)
	if (!turn_filings.is_prompt_line(normalized)) return undefined
	const parsed = PROMPT_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(normalized))

	return parsed.success && is_person(parsed.data) ? parsed.data : undefined
}

// The prompt line's text, or `undefined` when the harness wrote it or it does not read as one.
function person_text(line: string): string | undefined {
	const person = person_line(line)
	if (person === undefined) return undefined

	return time_reported_failure.result_text(person.message.content)
}

// A prompt line an automated notice wrote — a task notification or a subagent's hand-back, read off
// its `origin`.
function is_notice_line(line: string): boolean {
	const parsed = PROMPT_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(line))
	const kind = parsed.data?.origin?.kind

	return typeof kind === 'string' && NOTICE_ORIGINS.has(kind)
}

// **A prompt's text an automated notice wrote** — read off the text, for a payload with no `origin`.
function is_notice_text(prompt: string): boolean {
	return NOTICE_TAGS.some((tag) => prompt.includes(tag))
}

// A `user` prompt line the person typed or a notice wrote — what opens a turn. A skill body, a
// compaction summary or another harness line does not; nor does a queued mid-turn message, which is
// an `attachment` line, or a Stop-hook send-back, which continues the turn it sent back (#9747).
function is_send_back(line: string): boolean {
	return (time_transcript_line.parse_line(line)?.stop_feedback ?? '') !== ''
}

function is_turn_start(line: string): boolean {
	const normalized = codex_prompt.normalize(line)
	if (!turn_filings.is_prompt_line(normalized) || is_send_back(normalized)) return false
	const parsed = PROMPT_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(normalized))

	return parsed.success && (is_person(parsed.data) || is_notice_line(normalized))
}

// A prompt line the harness writes inside a turn: a skill body (`isMeta`) or a compaction summary.
// Every other prompt line, of whatever origin, is a turn boundary.
function is_inside_turn(line: string): boolean {
	const parsed = PROMPT_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(line))

	return parsed.data?.isMeta === true || parsed.data?.isCompactSummary === true
}

// A normalized prompt line that can open a turn — any but one the harness writes inside a turn.
function is_turn_boundary(line: string): boolean {
	return turn_filings.is_prompt_line(line) && !is_inside_turn(line)
}

// The line that opened this turn, past what the harness wrote inside it. An opener of an unknown
// origin is kept, so it reads as no person's prompt rather than letting an earlier one stand in.
function turn_opener(tail: string): string | undefined {
	return tail
		.split('\n')
		.map((line) => codex_prompt.normalize(line))
		.findLast((line) => is_turn_boundary(line))
}

// The person's line that opened this turn, or `undefined`. A send-back opener is read as no person's:
// its label is plain text a person can type, so it ends the earlier turn and grants nothing.
function opener_person(tail: string): PromptLine | undefined {
	const opener = turn_opener(tail)
	if (opener === undefined || is_send_back(opener)) return undefined

	return person_line(opener)
}

// **The prompt that opened this turn, when a person typed it** — '' when the harness opened it (a task
// notification, a subagent's hand-back, a send-back), so a question asked turns ago does not answer
// for a stop the run reached on its own since (`stop-decision.ts` → `is_question`).
function turn_prompt(tail: string): string {
	const person = opener_person(tail)
	if (person === undefined) return NO_PROMPT

	return time_reported_failure.result_text(person.message.content)
}

// A line the person typed in this turn, and when; `time` is `undefined` when the line carries none.
interface TurnLine {
	readonly text: string
	readonly time: string | undefined
}

// A line of this turn read as the person's: the opener unless a send-back wrote it; after it, only a
// queued mid-turn message of `human` origin (`queued_prompt`), never one that reads as a send-back.
function is_turn_person(line: string, offset: number): boolean {
	if (offset === 0) return !is_send_back(line)
	const queued = queued_prompt(line)

	return queued !== undefined && !is_send_back(queued)
}

function turn_line(line: string): TurnLine | undefined {
	const person = person_line(line)
	if (person === undefined) return undefined
	const text = time_reported_failure.result_text(person.message.content)

	return { text, time: person.timestamp ?? undefined }
}

// **The current turn's person lines, a message sent mid-turn included**, oldest first, each with its own
// time: the opener when the person typed it, then each queued message of theirs after it. A notice
// or a send-back opener is skipped, the queued lines after it still read; none when no opener is on
// the tail, so a queued line of an earlier turn never stands in.
function turn_person_lines(tail: string): ReadonlyArray<TurnLine> {
	const lines = tail.split('\n').map((line) => codex_prompt.normalize(line))
	const opener = lines.findLastIndex((line) => is_turn_boundary(line))
	if (opener === -1) return []

	return lines
		.slice(opener)
		.filter((line, offset) => is_turn_person(line, offset))
		.map((line) => turn_line(line))
		.filter((entry) => entry !== undefined)
}

// **This turn was opened by an automated notice, not the person**. False when no opener is on the tail.
function is_notice_turn(tail: string): boolean {
	const opener = turn_opener(tail)

	return opener !== undefined && is_notice_line(opener)
}

// **The tail from the line that opened this turn** — the person's last prompt, or a notice since —
// past any harness line inside the turn (a skill body), which `turn_filings.current_turn` would start
// at. A tail with no such line is returned whole.
function person_turn(tail: string): string {
	const lines = tail.split('\n')
	const start = lines.findLastIndex((line) => is_turn_start(line))

	return lines.slice(Math.max(start, 0)).join('\n')
}

// **The tail from the person's last prompt on**, the notices and hand-backs since included — the whole
// tail when no prompt of theirs is on it.
function since_person(tail: string): string {
	const lines = tail.split('\n')
	const start = lines.findLastIndex((line) => person_line(line) !== undefined)

	return lines.slice(Math.max(start, 0)).join('\n')
}

// **The person's last prompt on the tail**, past what the harness wrote after it (a skill body, a task
// notification) — `undefined` when no prompt of theirs is on it, so an unread prompt is told apart
// from one that asked nothing.
function person_prompt(tail: string): string | undefined {
	return tail
		.split('\n')
		.map((line) => person_text(line))
		.findLast((text) => text !== undefined)
}

// **Every prompt of the person's on the text**, oldest first — what a rule tracing a claim to the
// person's own words reads (`from-user-quote.ts`, `answered-decision.ts`).
function person_prompts(text: string): ReadonlyArray<string> {
	return text
		.split('\n')
		.map((line) => person_text(line))
		.filter((prompt) => prompt !== undefined)
}

// **The session's transcript as far back as `PROMPT_REACH_BYTES`** — the tail when the file is missing.
function session_reach(tail: string, transcript_path: string): string {
	if (!existsSync(transcript_path)) return tail

	return transcript_tail.read_tail(transcript_path, PROMPT_REACH_BYTES)
}

// **The transcript text the person's last prompt is read from** — the tail when it carries one, else a
// wider read reaching `PROMPT_REACH_BYTES` back: a large read after the prompt (a skill, a template)
// pushes it off the tail (joshuafolkken/kit#7781). A missing transcript leaves the tail as it is.
function prompt_reach(tail: string, transcript_path: string): string {
	if (person_prompt(tail) !== undefined || !existsSync(transcript_path)) return tail

	return transcript_tail.read_tail(transcript_path, PROMPT_REACH_BYTES)
}

// **The transcript is longer than `prompt_reach` reads** — a prompt not found then may lie before the
// read, so it is unknown. A transcript the read covers whole, with no prompt of the person's in it, has
// none (#9445).
function is_beyond_reach(transcript_path: string): boolean {
	return existsSync(transcript_path) && statSync(transcript_path).size > PROMPT_REACH_BYTES
}

const BLOCK_SCHEMA = z.object({ type: z.string(), id: z.string().nullish() })
const CALL_LINE_SCHEMA = z.object({
	type: z.literal('assistant'),
	message: z.object({ content: z.array(BLOCK_SCHEMA) }),
})

function is_call_line(line: string, tool_use_id: string): boolean {
	const call = CALL_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(line))
	if (!call.success) return false

	return call.data.message.content.some(
		(block) => block.type === 'tool_use' && block.id === tool_use_id,
	)
}

// **The person's prompt a tool call was made under** — their last prompt before the assistant line
// carrying `tool_use_id`, so a prompt sent while the call runs does not stand in for it
// (joshuafolkken/kit#8248). `undefined` when that line, or a prompt before it, is not on the text.
function call_prompt(text: string, tool_use_id: string): string | undefined {
	const lines = text.split('\n')
	const index = lines.findIndex((line) => is_call_line(line, tool_use_id))
	if (index === -1) return undefined

	return person_prompt(lines.slice(0, index).join('\n'))
}

// **The transcript up to the end of the call's line, reaching `PROMPT_REACH_BYTES` before it** — read
// from where the call is, not from the transcript's end, so a long session's growth after the call
// cannot carry it out of reach (joshuafolkken/kit#9093). The id's first occurrence is the call's own
// line, as its result comes after it; '' when the id is nowhere in the transcript.
function call_reach(transcript_path: string, tool_use_id: string): string {
	const content = readFileSync(transcript_path)
	const at = content.indexOf(tool_use_id)
	if (at === -1) return NO_PROMPT
	const line_end = content.indexOf('\n', at)
	const end = line_end === -1 ? content.length : line_end

	return content.subarray(Math.max(0, at - PROMPT_REACH_BYTES), end).toString('utf8')
}

// `call_prompt` read from the transcript — the tail first, then the reach before the call's line when
// the call or its prompt sits before the tail.
function call_prompt_at(transcript_path: string, tool_use_id: string): string | undefined {
	if (!existsSync(transcript_path)) return undefined
	const prompt = call_prompt(transcript_tail.read_tail(transcript_path), tool_use_id)
	if (prompt !== undefined) return prompt

	return call_prompt(call_reach(transcript_path, tool_use_id), tool_use_id)
}

// When the person last prompted on the tail, or `undefined` when no prompt of theirs is on it.
function prompt_time(tail: string): string | undefined {
	return tail
		.split('\n')
		.map((line) => person_line(line)?.timestamp ?? undefined)
		.findLast((time) => time !== undefined)
}

// The first dated line on the tail, or `undefined` when none is.
function tail_time(tail: string): string | undefined {
	return tail
		.split('\n')
		.map((line) => TIMED_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(line)).data?.timestamp)
		.find((time) => time !== undefined)
}

// **When the current pause began, as far as the tail shows** — what a recorded notify is compared
// against. A person's prompt ends the pause it reported, so the last one opens the next; with none on
// the tail, only a send dated inside the tail is provably after every prompt, and an older send is
// announced again (joshuafolkken/kit#3961).
function pause_start(tail: string): string | undefined {
	return prompt_time(tail) ?? tail_time(tail)
}

const last_prompt = {
	call_prompt,
	call_prompt_at,
	is_beyond_reach,
	is_notice_text,
	is_notice_turn,
	is_send_back,
	pause_start,
	person_prompt,
	person_prompts,
	person_turn,
	prompt_reach,
	prompt_reach_bytes: PROMPT_REACH_BYTES,
	session_reach,
	since_person,
	turn_person_lines,
	turn_prompt,
}

export { last_prompt }
