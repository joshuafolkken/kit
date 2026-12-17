import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { git_branch } from '#scripts/git/git-branch'
import { git_common_directory } from '#scripts/git/git-common-directory'
import { git_spawn } from '#scripts/git/git-spawn'
import { json_value } from '#scripts/lib/json-value'
import { observation_ledger_home } from '#scripts/observations/observation-ledger-home'
import { time_transcript_line } from '#scripts/time-runtime/time-transcript-line'
import { z } from 'zod'
import { hook_context, type HookContext } from './hook-context'
import { refusal_rule_id } from './refusal-rule-id'

// Every refusal a hook makes, and every demoted rule's notice (`is_notice`), one JSON line each, so a rule can be judged by how often it spoke.
//
// **The stamps in `scripts/josh/hook-decision.ts` answer "has this fired yet", never "how often"**,
// and they are overwritten on the next refusal. This ledger keeps what they drop: which hook, which
// rule, on which call, in which session — what a per-rule count reads (`josh hook:ledger`,
// joshuafolkken/kit#6664).
//
// **It lives in the common git directory, not in `.josh/`.** Every lane appends to the one file of
// its repository, a lane's worktree is removed with its lines otherwise, and nothing under `.git` is
// ever staged with a run.

const LEDGER_DIRECTORY = 'hook-ledger'
const LEDGER_EXTENSION = '.jsonl'
const COMMAND_HEAD = 80
// A reason with no `⛔ <rule>:` opening is named by its own opening, as long as `rule-value.ts` reads.
const RULE_HEAD = 48
// Every scope line is one rule, however its wording reads (`agent_session_role.SCOPE_OPENING`).
const SCOPE_RULE = 'session scope'
// A Stop payload names no tool; the stop itself is the call that was refused.
const STOP_TOOL = 'Stop'
const COMMAND_FIELDS: ReadonlyArray<string> = ['command', 'file_path', 'pattern', 'url', 'prompt']
// The sub-rule a session-scope refusal names (joshuafolkken/kit#5793), so its count can be broken down.
const MATCHED_OPENING = ' Matched rule: '
const MATCHED_PATTERN = new RegExp(String.raw`${MATCHED_OPENING}(.+?)\.(?:\s|$)`, 'u')
// A reason naming no `Matched rule:` is told apart by its first sentence after the rule's colon, so
// each opening of one rule (`reply-close.ts`) is its own variant.
const SENTENCE_END = /[.;](?:\s|$)/u
// A word carrying a path, and a count, vary per call; each becomes one token so one variant is one label.
const WORD_GAP = /\s+/u
const NUMBER_RUN = /\d+/gu
const PATH_TOKEN = '<path>'
const NUMBER_TOKEN = 'N'

const input_schema = z.record(z.string(), z.unknown())

// Each field falls back on its own, so a `null` transcript (`hook-decision.ts` reads it nullish) keeps
// the tool and command it came with; `command_of` reads the input whatever its shape.
const payload_schema = z.object({
	tool_name: z.string().catch(''),
	tool_input: z.unknown().optional(),
	transcript_path: z.string().catch(''),
	// Stamped by the harness on a call made inside a subagent; absent on the main thread and on `Stop`.
	agent_type: z.string().catch(''),
	agent_id: z.string().catch(''),
})

const EMPTY_PAYLOAD = payload_schema.parse({})

// The refusing shape a `Stop` hook writes (`stop_rules.block_envelope`); a notice alone holds nothing.
const block_schema = z.object({ decision: z.literal('block'), reason: z.string() })

interface HookLedgerEntry {
	at: string
	hook: string
	rule: string
	// The `Matched rule:` a refusal names; else the variant its first sentence reads (`variant_of`),
	// '' where its opening names no rule.
	matched: string
	tool: string
	role: string
	// Absent where the branch names no Issue.
	issue: number | undefined
	session: string
	command: string
	// The subagent that made the call, '' on the main thread (joshuafolkken/kit#9871).
	agent_type: string
	agent_id: string
	// A demoted rule's notice: its call ran, so it is no refusal (`hook-demoted.ts`).
	is_notice: boolean
}

interface Refusal {
	hook: string
	reason: string
	raw_payload: string
	is_notice?: boolean | undefined
}

interface RecordOptions {
	context?: HookContext | undefined
	is_notice?: boolean | undefined
}

// Idempotent, so a reader can re-name a line an older ledger wrote.
function rule_of(reason: string): string {
	const opening = reason.trim()

	if (opening.startsWith(agent_session_role.SCOPE_OPENING)) return SCOPE_RULE

	const guard = time_transcript_line.guard_from_refusal(reason)

	// Capped on both branches, so a key written here and the one re-named on read (and matched by
	// `hook-demoted.ts`) agree.
	return (guard === '' ? opening : guard).slice(0, RULE_HEAD)
}

// A line is named by the refusing rule's id where one was noted (joshuafolkken/kit#9893), so the
// catalog matches it however the refusal's prose reads; a guard with no catalog row keeps its prose name.
function name_of(reason: string): string {
	return refusal_rule_id.of(reason) ?? rule_of(reason)
}

function names_rule(body: string): boolean {
	return (
		time_transcript_line.guard_from_refusal(body) !== '' ||
		body.startsWith(agent_session_role.SCOPE_OPENING)
	)
}

function token_of(word: string): string {
	return word.includes('/') ? PATH_TOKEN : word.split(NUMBER_RUN).join(NUMBER_TOKEN)
}

// The first sentence after the opening's colon, each path and count one token; '' with no colon.
function variant_of(reason: string): string {
	const body = time_transcript_line.refusal_body(reason)
	if (!names_rule(body)) return ''

	const headline = body.split('\n', 1)[0] ?? ''
	const colon = headline.indexOf(':')
	if (colon === -1) return ''

	const sentence = headline.slice(colon + 1).split(SENTENCE_END, 1)[0] ?? ''

	const tokens = sentence.trim().split(WORD_GAP)

	return tokens
		.map((word) => token_of(word))
		.join(' ')
		.slice(0, RULE_HEAD)
		.trimEnd()
}

function matched_of(reason: string): string {
	return MATCHED_PATTERN.exec(reason)?.[1] ?? variant_of(reason)
}

// The call's opening: the shell line, the file or the pattern — whichever field the tool carries.
function command_of(input: unknown): string {
	const fields = input_schema.safeParse(input).data ?? {}
	const value = COMMAND_FIELDS.map((key) => fields[key]).find((field) => typeof field === 'string')

	return typeof value === 'string' ? value.slice(0, COMMAND_HEAD) : ''
}

function payload_of(raw_payload: string): z.infer<typeof payload_schema> {
	return json_value.parse_with(raw_payload, payload_schema) ?? EMPTY_PAYLOAD
}

// A payload naming no tool, no session and no call is no agent's call (a hook launched bare), so it
// is not a refusal of anything.
function is_empty_payload(raw_payload: string): boolean {
	const payload = payload_of(raw_payload)

	return (
		payload.tool_name === '' &&
		payload.transcript_path === '' &&
		command_of(payload.tool_input) === ''
	)
}

function entry_of(
	refusal: Refusal,
	branch: string,
	now: Date,
	environment: HookContext['env'],
): HookLedgerEntry {
	const payload = payload_of(refusal.raw_payload)

	return {
		at: now.toISOString(),
		hook: refusal.hook,
		rule: name_of(refusal.reason),
		matched: matched_of(refusal.reason),
		tool: payload.tool_name === '' ? STOP_TOOL : payload.tool_name,
		role: environment[agent_session_role.KEY] ?? '',
		issue: git_branch.issue_from_branch(branch),
		session: payload.transcript_path,
		command: command_of(payload.tool_input),
		agent_type: payload.agent_type,
		agent_id: payload.agent_id,
		is_notice: refusal.is_notice === true,
	}
}

// A named ledger's home in the common git directory, shared with `confirmation-ledger.ts`.
// `undefined` outside a repository and under a test run, so a suite never writes the real ledger.
function directory_of(name: string, context: HookContext): string | undefined {
	if (context.env['VITEST'] !== undefined) return undefined

	const common = git_common_directory.repository(context.cwd)

	return common === undefined
		? undefined
		: path.join(common, git_common_directory.STATE_DIRECTORY, name)
}

function ledger_directory(context: HookContext = hook_context.from_process()): string | undefined {
	return directory_of(LEDGER_DIRECTORY, context)
}

// The day file an entry stamped `at` goes to.
function day_file(directory: string, at: string): string {
	return path.join(
		directory,
		`${observation_ledger_home.ledger_date(new Date(at))}${LEDGER_EXTENSION}`,
	)
}

async function append_line(entry: object, at: string, directory: string): Promise<void> {
	await mkdir(directory, { recursive: true })
	await appendFile(day_file(directory, at), `${JSON.stringify(entry)}\n`)
}

// **The ledger only counts, so it never fails the hook.** A line it could not write leaves the
// refusal standing exactly as it was emitted.
async function record(
	refusal: Refusal,
	{ directory, context }: { directory: string | undefined; context: HookContext },
): Promise<void> {
	if (directory === undefined || is_empty_payload(refusal.raw_payload)) return

	try {
		const branch = await git_spawn.read(['-C', context.cwd, 'rev-parse', '--abbrev-ref', 'HEAD'])

		const entry = entry_of(refusal, branch, new Date(), context.env)

		await append_line(entry, entry.at, directory)
	} catch {
		// Nothing to report to: the hook has already answered the call.
	}
}

// The hooks' one call: nothing is written for an outcome that refused nothing, or for an empty
// payload (`record`). `is_notice` marks a demoted rule's notice, written so its count stays readable.
async function record_reason(
	hook: string,
	reason: string | undefined,
	raw_payload: string,
	{ context = hook_context.from_process(), is_notice = false }: RecordOptions = {},
): Promise<void> {
	if (reason !== undefined) {
		await record(
			{ hook, reason, raw_payload, is_notice },
			{ directory: ledger_directory(context), context },
		)
	}
}

// The reason a written `Stop` envelope sends the turn back with, or `undefined` for one that holds nothing.
function blocked_reason(envelope: string): string | undefined {
	return json_value.parse_with(envelope, block_schema)?.reason
}

const hook_ledger = {
	LEDGER_EXTENSION,
	MATCHED_OPENING,
	STOP_TOOL,
	append_line,
	blocked_reason,
	command_of,
	directory_of,
	ledger_directory,
	matched_of,
	record,
	record_reason,
	RULE_HEAD,
	rule_of,
}

export type { HookLedgerEntry }
export { hook_ledger }
