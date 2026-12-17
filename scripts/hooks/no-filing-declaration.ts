import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { session_handoff_line } from '#scripts/josh/session-handoff-line'
import { json_value } from '#scripts/lib/json-value'
import { issue_citation } from '#scripts/rules/issue-citation'
import { unasked_filing } from '#scripts/rules/unasked-filing'
import { z } from 'zod'

// **A consultation session can declare no-filing work once** (joshuafolkken/kit#9076). Without it
// every prompt that dispatches the producer must carry the no-filing phrase, and a short fix-and-look loop
// pays a round trip each time the phrase is forgotten.
//
// **Only the person's own prompt declares it.** The record is written from the `UserPromptSubmit`
// payload's `prompt`, which the harness fills with what the person typed — an assistant turn, a
// subagent's hand-back, a tool result and a compaction summary never reach that hook. Quoted text
// does not count (`unasked_filing.own_words`), so discussing the phrase is not declaring it.
//
// **It lives as long as the session's transcript, minus a resume.** The record sits beside the
// transcript, in the session directory the harness keeps the subagents' launch records in, so a new
// session (`/clear` included) starts without it and a compaction, which keeps the transcript, keeps
// it. A `--resume` keeps the transcript too, so its `SessionStart` drops the record: the first prompt
// after a resume must not reach an edit before the person has seen the declaration again.
const DECLARE = 'このセッションは起票せずに'
// `DECLARE` is the phrase the documents show; the same phrase with the particle `de-wa` in place of
// `wa` declares too — on 2026-11-28 it recorded nothing and the producer was refused. No other
// spelling is read. The plain "do not file" ending declares too (joshuafolkken/kit#9382), but only
// as a closed statement: followed by the end, a space or a stop, never by a word that turns it into a
// question or a plan. English declares only as a whole line, a closed statement with a stop at most at
// its end: "do not file" inside a sentence is the per-prompt negation, never a declaration. The text is
// read NFKC-normalized, so full-width letters and stops count as their plain forms.
const DECLARED: ReadonlyArray<RegExp> = [
	/このセッション(?:は|では)起票(?:せずに|しない(?=$|[\s。、，．,.!！]))/mu,
	/^[ \t]*(?:this session:[ \t]*no filing|no filing (?:in|for) this session|(?:do not|don['’]t) file in this session)[.!]?[ \t]*$/imu,
]
// The end is read before the declaration, so a phrase here never declares; `END` is the one the
// documents show first. The English end, like the English declaration, ends only as a whole line, so
// "Don't end no-filing mode yet." ends nothing.
const END_PHRASES = ['起票せずにモードを終了', 'end no-filing mode'] as const
const [END, END_ENGLISH] = END_PHRASES
const ENDING: ReadonlyArray<RegExp> = [
	new RegExp(END, 'u'),
	new RegExp(String.raw`^[ \t]*${END_ENGLISH}[.!]?[ \t]*$`, 'imu'),
]
// The progress rule while declared; `session-language-cli.ts` prints it in place of the board rule.
// It carries the trigger and the pointer only: the report's buckets and line rules live once, in the
// section it names.
const PROGRESS_RULE =
	'No-filing declared: a progress-only question gets this session\'s own work, `prompts/collaboration-workflow/report-format.md` → "起票せずの進捗報告"; 「ボード」 or "board" asked for → `pnpm josh run:board --chat`, verbatim in one code block.'
const RECORD_FILE = 'no-filing-declaration.json'

// **The person approves a dependency by name** (joshuafolkken/kit#9217): a line of their own prompt
// that is the phrase and package names only; with a word that cannot be a package name, the line
// approves nothing (a plain English word can be one, so it counts as a name). The names share
// the declaration's life — `END` and a resume drop them — and stay after use, so a failed add can be
// retried. The `:` is required in every language: a plain English word passes as a name, so without it
// "approve dependency updates later" would approve two names.
const APPROVE_PHRASES = ['依存の追加を承認', 'approve dependency', 'approve dependencies'] as const
const [APPROVE] = APPROVE_PHRASES
const APPROVING_LINE = new RegExp(`^(?:${APPROVE_PHRASES.join('|')})[:：](.+)$`, 'gimu')
const NAME_SEPARATOR = /[\s,、。]+/u
const PACKAGE_NAME = /^(?:@[a-z\d][\w.-]*\/)?[a-z\d][\w.-]*$/u
const APPROVAL_FILE = 'approved-packages.json'
// A prompt holding a tag, a quotation mark or a backtick approves nothing at all. Pasted text and a
// harness notification arrive wrapped in a tag and could forge its closing one; a quotation can span
// lines, and removing one that shares the approval's line would leave a line that approves. An
// apostrophe between two Latin letters is a contraction ("Let's"), not a quotation mark; beside kana
// or kanji it stays a quotation mark.
const NOT_OWN_WORDS = /[<「」『』“”‘"`]|(?<![A-Za-z])['’]|['’](?![A-Za-z])/u

const PROMPT_SCHEMA = z.object({
	hook_event_name: z.literal('UserPromptSubmit'),
	prompt: z.string(),
	transcript_path: z.string().min(1),
})
const RESUME_SCHEMA = z.object({
	hook_event_name: z.literal('SessionStart'),
	source: z.literal('resume'),
	transcript_path: z.string().min(1),
})
const RECORD_SCHEMA = z.object({ declaration: z.string().min(1) })
const APPROVAL_SCHEMA = z.array(z.string())

function record_path(transcript_path: string, file_name: string = RECORD_FILE): string {
	return path.join(transcript_path.replace(/\.jsonl$/u, ''), file_name)
}

function clear(transcript_path: string): void {
	rmSync(record_path(transcript_path), { force: true })
	rmSync(record_path(transcript_path, APPROVAL_FILE), { force: true })
}

function normalized_words(prompt: string): string {
	return unasked_filing.own_words(prompt).normalize('NFKC')
}

function approved_packages(transcript_path: string): ReadonlySet<string> {
	const file_path = record_path(transcript_path, APPROVAL_FILE)
	if (!existsSync(file_path)) return new Set()
	const parsed = APPROVAL_SCHEMA.safeParse(
		json_value.parse_or_undefined(readFileSync(file_path, 'utf8')),
	)

	return new Set(parsed.data)
}

function line_packages(names: string): Array<string> {
	const packages = names.split(NAME_SEPARATOR).filter((name) => name !== '')

	return packages.every((name) => PACKAGE_NAME.test(name)) ? packages : []
}

function approving_packages(prompt: string): Array<string> {
	if (NOT_OWN_WORDS.test(prompt)) return []
	// No quotation is left to remove, so the lines are read whole: the quote stripping of `own_words`
	// would cut the text between two contractions out of an approving line.
	const prose = issue_citation.prose_lines(prompt).join('\n').normalize('NFKC')
	const lines = prose.matchAll(APPROVING_LINE)

	return [...lines].flatMap(([, names = '']) => line_packages(names))
}

function record_approval(prompt: string, transcript_path: string): void {
	const packages = approving_packages(prompt)
	if (packages.length === 0) return
	const file_path = record_path(transcript_path, APPROVAL_FILE)
	const approved = new Set([...approved_packages(transcript_path), ...packages])

	mkdirSync(path.dirname(file_path), { recursive: true })
	writeFileSync(file_path, JSON.stringify([...approved]))
}

function declaration(transcript_path: string): string | undefined {
	const file_path = record_path(transcript_path)
	if (!existsSync(file_path)) return undefined
	const parsed = RECORD_SCHEMA.safeParse(
		json_value.parse_or_undefined(readFileSync(file_path, 'utf8')),
	)

	return parsed.data?.declaration
}

function is_declared(transcript_path: string): boolean {
	return declaration(transcript_path) !== undefined
}

// The end is read before the declaration and before the prompt's own grant: the `END` phrase also
// carries the no-filing phrase.
function is_ending(prompt: string): boolean {
	const words = normalized_words(prompt)

	return ENDING.some((pattern) => pattern.test(words))
}

function declares(text: string): boolean {
	const words = normalized_words(text)

	return DECLARED.some((pattern) => pattern.test(words))
}

// The declaring line, kept as the person wrote it — quotes and code spans included — so the closing
// note shows their own words.
function declaring_line(prompt: string): string | undefined {
	if (is_ending(prompt) || !declares(prompt)) return undefined

	return prompt
		.split('\n')
		.find((line) => declares(line))
		?.trim()
}

function settle(prompt: string, transcript_path: string): string | undefined {
	const file_path = record_path(transcript_path)
	if (is_ending(prompt)) clear(transcript_path)
	else record_approval(prompt, transcript_path)
	const declared = declaring_line(prompt)
	if (declared === undefined) return declaration(transcript_path)
	mkdirSync(path.dirname(file_path), { recursive: true })
	writeFileSync(file_path, JSON.stringify({ declaration: declared }))

	return declared
}

// The declaration in force once this hook payload is applied; `undefined` when none is.
function update(raw_payload: string): string | undefined {
	const value = json_value.parse_or_undefined(raw_payload)
	const resumed = RESUME_SCHEMA.safeParse(value)
	if (resumed.success) clear(resumed.data.transcript_path)
	const submitted = PROMPT_SCHEMA.safeParse(value)
	if (!submitted.success) return undefined

	return settle(submitted.data.prompt, submitted.data.transcript_path)
}

// The session's facts only — the phrase in force and the one that ends it; what a declaration permits
// is `no-filing.md` → "handoff" (the scope line beside it points there), the close paragraph
// `principles.md` → "concise-reply".
function line_for(declared: string): string {
	return `No-filing declared for this session (「${declared}」; 「${END}」 or 「${END_ENGLISH}」 on a line by itself ends it); each reply's close paragraph opens with 起票せずに宣言中 — 「${declared}」; a no-news notice reply is its close alone, without it (\`principles.md\` → "concise-reply").`
}

const REQUEST_SCHEMA = z.object({ prompt: z.string() })

// A prompt that asks for no-filing work in its own words, without a session declaration
// (joshuafolkken/kit#9520); the end phrase carries the no-filing phrase but asks for none.
function is_requested(raw_payload: string): boolean {
	const parsed = REQUEST_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!parsed.success) return false
	const { prompt } = parsed.data

	return !is_ending(prompt) && unasked_filing.is_no_filing(prompt)
}

// The per-prompt line, `''` without a declaration. A failure costs only this line, never the hook's
// other lines.
function prompt_line(raw_payload: string): string {
	try {
		const declared = update(raw_payload)

		return declared === undefined ? '' : line_for(declared)
	} catch {
		return ''
	}
}

// The `session-resume` hook (`SessionStart`, matcher `resume`): drops the record, prints nothing.
async function end_on_resume(
	read_payload: () => Promise<string> = session_handoff_line.read_stdin,
): Promise<void> {
	update(await read_payload())
}

const no_filing_declaration = {
	APPROVE,
	approved_packages,
	DECLARE,
	END,
	end_on_resume,
	is_declared,
	is_ending,
	is_requested,
	PROGRESS_RULE,
	prompt_line,
	update,
}

export { no_filing_declaration }
