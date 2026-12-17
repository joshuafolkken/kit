import { existsSync } from 'node:fs'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { pr_human_merge_spelling } from '#scripts/followup/pr-human-merge-spelling'
import { json_value } from '#scripts/lib/json-value'
import { last_prompt } from '#scripts/rules/last-prompt'
import { own_words } from '#scripts/rules/own-words'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { z } from 'zod'
import type { HookContext } from './hook-context'

// **A shared-state command the person instructs in their own prompt runs on the main line.** A
// consultation shell refuses every shared-state write (`implementation-shell-deny.ts`); some of them
// are a person's decision by design, and the person asking for it in this turn's prompt is that
// decision, the same as typing it in a terminal. A run never decides one.
//
// Only the person's main line is granted: a call carrying `agent_id` is a subagent's, and a session a
// kit launcher started (`agent_session_role.is_launched`) is a run's. Only the prompt that opened
// this turn grants, when the person typed it (`last_prompt.turn_prompt`): a skill body, a task
// notice or a subagent's hand-back is not the person, and an earlier turn's line does not carry over.
// Only a line wholly in the person's own words counts (`own_words.whole_lines`): a quoted phrase, a
// code span or a fenced block is shown, not said, and a line holding one is not read at all. Each
// line is NFKC-normalized, lower-cased and its spaces collapsed, so full-width digits and signs read
// as typed on a phone. Japanese reads the ask at the line's end; English is a closed whole-line
// grammar, so a question, a condition or a negation never matches.

// What the turn's prompt must show for a command: a line read as the instruction, and, for a merge,
// the prompt time the command carries (`pr-human-merge.ts` binds the head to it).
interface Grant {
	readonly is_instruction: (line: string) => boolean
	readonly prompted_at?: string
}

// The grant a command needs, or `undefined` when the entry does not cover the command.
type Instruction = (command: string) => Grant | undefined

interface TurnPrompt {
	readonly lines: ReadonlyArray<string>
	readonly time: string | undefined
}

// The English frame around an ask: `ok` / `okay` / `yes`, `please`, `go ahead and` before it;
// `please` / `pls` and a run of `.` or `!` after it.
const EN_PREFIX = '(?:(?:ok|okay|yes),? )?(?:please )?(?:go ahead and )?'
const EN_SUFFIX = '(?: (?:please|pls))?[.!]*'

function english_ask(body: string): RegExp {
	return new RegExp(`^${EN_PREFIX}${body}${EN_SUFFIX}$`, 'u')
}

const RELEASE = 'pnpm josh release'
const RELEASE_EN = english_ask('(?:release(?: it| now)?|pnpm josh release)')
// The line ends with the ask, after any prefix, with closing punctuation at most: a question, a
// sequence or a refusal ends otherwise.
const RELEASE_ASK = /リリース(?:して(?:ください)?|お願い(?:します)?)[、。!]*$/u

function is_release_line(line: string): boolean {
	return RELEASE_EN.test(line) || RELEASE_ASK.test(line)
}

// `josh release` publishes, which a person decides (`docs/maintainers/release.md`). Only the bare
// command: its `--dry-run` passes as a read (`josh-commands-versioning.ts`).
function release_line(command: string): Grant | undefined {
	return command === RELEASE ? { is_instruction: is_release_line } : undefined
}

const HUMAN_MERGE_COMMAND = `pnpm josh ${pr_human_merge_spelling.COMMAND}`
const HUMAN_MERGE_PREFIX = `${HUMAN_MERGE_COMMAND} `
// The merge ask ends the line the same way, its number before it or right after it.
const MERGE_ASK = /(?:マージ(?:して(?:ください)?|お願い(?:します)?)|マージして ?[1-9]\d*)[、。!]*$/u
// English names its pull request right after `merge`; the number rule below reads which one.
const MERGE_EN = english_ask(String.raw`merge (?:#|pr ?#?)?\d+`)
// A number touches no Latin letter, kanji, digit or dotted digit and has no leading zero: a version,
// a sha fragment, a zero-padded number and a counted noun are not one.
const NUMBER =
	/(?<![\p{Script=Latin}\p{Script=Han}\d]|\d\.)[1-9]\d*(?![\p{Script=Latin}\p{Script=Han}\d]|\.\d)/gu
// A number marked as a pull request's: `#N`, `PR N`, `PR#N`.
const MARKED =
	/(?:#|(?<!\p{Script=Latin})pr ?#?)(?<number>[1-9]\d*)(?![\p{Script=Latin}\p{Script=Han}\d]|\.\d)/giu

// The numbers a line names: the marked ones when it marks any, else every bare number.
function named_numbers(line: string): ReadonlyArray<number> {
	const marked = [...line.matchAll(MARKED)].map((match) => Number(match.groups?.['number']))

	return marked.length > 0 ? marked : [...line.matchAll(NUMBER)].map((match) => Number(match[0]))
}

function names_only(line: string, pr_number: number): boolean {
	const numbers = named_numbers(line)

	return numbers.length === 1 && numbers[0] === pr_number
}

// The person names the pull request themselves, as the line's one number, in either language; the
// hook never picks it.
function merge_instruction(pr_number: number): (line: string) => boolean {
	return (line) => (MERGE_EN.test(line) || MERGE_ASK.test(line)) && names_only(line, pr_number)
}

// A `needs-human-merge` wait ends with the person merging (`followup-human-merge.ts`); their merge
// line is that merge, for the one pull request it names. The command merges only a kit lane's pull
// request, at the head the branch carried when the person typed the line (`pr-human-merge.ts`).
function human_merge_line(command: string): Grant | undefined {
	if (!command.startsWith(HUMAN_MERGE_PREFIX)) return undefined
	const request = pr_human_merge_spelling.parse(command.slice(HUMAN_MERGE_PREFIX.length))
	if (request === undefined) return undefined

	return { is_instruction: merge_instruction(request.pr_number), prompted_at: request.prompted_at }
}

// The one allow list: each entry names why the person's line is enough.
const INSTRUCTIONS: ReadonlyArray<Instruction> = [release_line, human_merge_line]

const MAIN_LINE_SCHEMA = z.object({
	tool_name: z.literal('Bash'),
	tool_input: z.unknown(),
	transcript_path: z.string().min(1),
	// Absent on the main line: any value, a subagent's id included, fails the parse.
	agent_id: z.never().optional(),
})

const NO_TURN: TurnPrompt = { lines: [], time: undefined }

// Spaces and tabs only: a line break ends the shell command, so a second line never passes.
function normalized(command: string): string {
	return command.trim().replaceAll(/[ \t]+/gu, ' ')
}

function prompt_line(line: string): string {
	return line.normalize('NFKC').toLowerCase().trim().replaceAll(/\s+/gu, ' ')
}

// The person's own lines of the prompt that opened this turn, and when they typed it.
function read_turn(transcript_path: string): TurnPrompt {
	if (!existsSync(transcript_path)) return NO_TURN
	const reach = last_prompt.prompt_reach(
		transcript_tail.read_tail(transcript_path),
		transcript_path,
	)
	const lines = own_words.whole_lines(last_prompt.turn_prompt(reach))

	return {
		lines: lines.map((line) => prompt_line(line)),
		time: last_prompt.turn_prompt_time(reach),
	}
}

function grant_for(command: string): Grant | undefined {
	return INSTRUCTIONS.map((grant_of) => grant_of(command)).find((grant) => grant !== undefined)
}

function is_shown(grant: Grant, turn: TurnPrompt): boolean {
	if (grant.prompted_at !== undefined && grant.prompted_at !== turn.time) return false

	return turn.lines.some((line) => grant.is_instruction(line))
}

interface MainLineCall {
	readonly command: string
	readonly transcript_path: string
}

function main_line_call(
	raw_payload: string,
	environment: HookContext['env'],
): MainLineCall | undefined {
	const call = MAIN_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!call.success || agent_session_role.is_launched(environment)) return undefined
	const command = normalized(time_shell.bash_command(call.data.tool_input))

	return { command, transcript_path: call.data.transcript_path }
}

// Whether the call is a command the person instructed this turn, on their main line.
function grants(raw_payload: string, environment: HookContext['env']): boolean {
	const call = main_line_call(raw_payload, environment)
	const grant = call === undefined ? undefined : grant_for(call.command)
	if (call === undefined || grant === undefined) return false

	return is_shown(grant, read_turn(call.transcript_path))
}

const RELEASE_HINT =
	" A line of the person's own words in this turn's prompt grants it: `リリースして` or `release`."
const NO_PERSON_TURN = ' Only a prompt the person typed this turn grants a merge.'

function merge_hint(time: string | undefined): string {
	if (time === undefined) return NO_PERSON_TURN

	return ` The person's own line must name the PR as its only number: \`<N> マージして\` or \`merge <N>\`; when it names none, ask them to type the PR number. Then run \`${HUMAN_MERGE_PREFIX}<N> --prompted-at ${time}\` (this turn's prompt time).`
}

// **A refused grantable command on the main line names the form that passes**: the session cannot
// see the prompt's time, and the person must name the pull request themselves.
function hint(raw_payload: string, environment: HookContext['env']): string {
	const call = main_line_call(raw_payload, environment)
	if (call?.command === RELEASE) return RELEASE_HINT
	if (call?.command.startsWith(HUMAN_MERGE_COMMAND) !== true) return ''

	return merge_hint(read_turn(call.transcript_path).time)
}

const person_instruction = { grants, hint }

export { person_instruction }
