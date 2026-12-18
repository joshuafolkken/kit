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
// are a person's decision by design, and the person asking for it in a line of this turn is that
// decision, the same as typing it in a terminal. A run never decides one.
//
// Only the person's main line is granted: a call carrying `agent_id` is a subagent's, and a session a
// kit launcher started (`agent_session_role.is_launched`) is a run's. Only the current turn's person
// lines grant, a message sent mid-turn included (`last_prompt.turn_person_lines`): a skill body, a
// task notice or a subagent's hand-back is not the person, and an earlier turn's line does not carry
// over.
// Only a line wholly in the person's own words counts (`own_words.whole_lines`): a quoted phrase, a
// code span or a fenced block is shown, not said, and a line holding one is not read at all. Each
// line is NFKC-normalized, lower-cased and its spaces collapsed, so full-width digits and signs read
// as typed on a phone. Each language is a closed whole-line grammar, so a question, a condition, a
// negation or a second number never matches.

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

// The Japanese frame: an okay word (`ok`, `okay` or its three Japanese forms) and a comma before
// the ask; the ask itself in its plain, polite or request form; closing punctuation after it.
const JA_PREFIX = '(?:(?:ok|okay|はい|うん|了解)[、,]? ?)?'
const JA_ASK = '(?:して(?:ください)?|お願い(?:します)?)'

function japanese_ask(body: string): RegExp {
	return new RegExp(`^${JA_PREFIX}${body}[、。!]*$`, 'u')
}

// A number with no leading zero, captured as `name`.
function number_slot(name: string): string {
	return String.raw`(?<${name}>[1-9]\d*)`
}

// A pull request's number: `N`, `#N`, `PR N` or `PR#N`.
function pull_slot(name: string): string {
	return `(?:#|pr ?#?)?${number_slot(name)}`
}

const RELEASE = 'pnpm josh release'
const RELEASE_EN = english_ask('(?:release(?: it| now)?|pnpm josh release)')
// A leading bare number is the decision row the person answers, read as nothing more.
const RELEASE_JA = japanese_ask(`(?:${number_slot('row')} ?(?:[をの] ?)?)?リリース${JA_ASK}`)

function is_release_line(line: string): boolean {
	return RELEASE_EN.test(line) || RELEASE_JA.test(line)
}

// `josh release` publishes, which a person decides (`docs/maintainers/release.md`). Only the bare
// command: its `--dry-run` passes as a read (`josh-commands-versioning.ts`).
function release_line(command: string): Grant | undefined {
	return command === RELEASE ? { is_instruction: is_release_line } : undefined
}

const HUMAN_MERGE_COMMAND = `pnpm josh ${pr_human_merge_spelling.COMMAND}`
const HUMAN_MERGE_PREFIX = `${HUMAN_MERGE_COMMAND} `
// English names its pull request right after `merge`; Japanese names it once, before the ask (with
// an optional object particle) or right after it.
const MERGE_EN = english_ask(`merge ${pull_slot('number')}`)
const MERGE_JA = japanese_ask(
	`(?:${pull_slot('before')} ?(?:[をの] ?)?)?マージ${JA_ASK}(?: ?${pull_slot('after')})?`,
)

// The number slots a merge line fills, in whichever grammar it matches; none when it is no merge line.
function merge_groups(line: string): Partial<Record<string, string>> {
	return MERGE_EN.exec(line)?.groups ?? MERGE_JA.exec(line)?.groups ?? {}
}

// The pull request a merge line names when exactly one slot holds a number: `undefined` when it is no
// merge line, or a Japanese line fills the slot both before and after the ask.
function asked_number(line: string): number | undefined {
	const groups = merge_groups(line)
	const slots = [groups['number'], groups['before'], groups['after']]
	const named = slots.filter((slot) => slot !== undefined)

	return named.length === 1 ? Number(named[0]) : undefined
}

// The person names the pull request themselves, in the grammar's one number slot, in either
// language; the hook never picks it.
function merge_instruction(pr_number: number): (line: string) => boolean {
	return (line) => asked_number(line) === pr_number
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

// Spaces and tabs only: a line break ends the shell command, so a second line never passes.
function normalized(command: string): string {
	return command.trim().replaceAll(/[ \t]+/gu, ' ')
}

function prompt_line(line: string): string {
	return line.normalize('NFKC').toLowerCase().trim().replaceAll(/\s+/gu, ' ')
}

// The person's lines of the current turn, a message sent mid-turn included: each one's own words and
// the time it carries.
function read_turn(transcript_path: string): ReadonlyArray<TurnPrompt> {
	if (!existsSync(transcript_path)) return []
	const reach = last_prompt.prompt_reach(
		transcript_tail.read_tail(transcript_path),
		transcript_path,
	)

	return last_prompt.turn_person_lines(reach).map(({ text, time }) => ({
		lines: own_words.whole_lines(text).map((line) => prompt_line(line)),
		time,
	}))
}

function grant_for(command: string): Grant | undefined {
	return INSTRUCTIONS.map((grant_of) => grant_of(command)).find((grant) => grant !== undefined)
}

// The instruction and the time are read off the same line, so a merge binds to the time of the line
// that asked for it.
function is_shown_in(grant: Grant, prompt: TurnPrompt): boolean {
	if (grant.prompted_at !== undefined && grant.prompted_at !== prompt.time) return false

	return prompt.lines.some((line) => grant.is_instruction(line))
}

function is_shown(grant: Grant, turn: ReadonlyArray<TurnPrompt>): boolean {
	return turn.some((prompt) => is_shown_in(grant, prompt))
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
	" A line of the person's own words in this turn, a message sent mid-turn included, grants it: `リリースして` or `release`."
const NO_PERSON_TURN =
	' No dated line the person typed is in this turn; only one, a message sent mid-turn included, grants a merge.'

// The time of the person's latest line in this turn that names a pull request to merge, else of their
// latest line.
function hint_time(turn: ReadonlyArray<TurnPrompt>): string | undefined {
	const naming = turn.findLast((prompt) =>
		prompt.lines.some((line) => asked_number(line) !== undefined),
	)

	return (naming ?? turn.at(-1))?.time
}

function merge_hint(time: string | undefined): string {
	if (time === undefined) return NO_PERSON_TURN

	return ` The person's own line must name the PR as its only number: \`<N> マージして\` or \`merge <N>\`; when it names none, ask them to type the PR number. Then run \`${HUMAN_MERGE_PREFIX}<N> --prompted-at ${time}\` (the time of the person's line that names it).`
}

const EXACT_FORM =
	' Run the command alone, exactly in that form: no `2>&1`, no `cd … &&`, no pipe — only the exact form is granted.'

// A grantable command the session wrapped or appended to (`2>&1`, `cd … &&`, a pipe) is refused like
// any write; the refusal says to run it again exactly.
function appended_note(command: string): string {
	return grant_for(command) === undefined ? EXACT_FORM : ''
}

const RELEASE_FORM = ` The command it grants is \`${RELEASE}\`.`

// The command as a whole word of the shell line, so `josh release:github` is not `josh release`.
function command_call(command: string): RegExp {
	return new RegExp(String.raw`(?:^|[\s;&|(])${command}(?=$|[\s;&|)])`, 'u')
}

const RELEASE_CALL = command_call(RELEASE)
const HUMAN_MERGE_CALL = command_call(HUMAN_MERGE_COMMAND)

// **A refused grantable command on the main line names the form that passes**: the session cannot
// see the prompt's time, and the person must name the pull request themselves.
function hint(raw_payload: string, environment: HookContext['env']): string {
	const call = main_line_call(raw_payload, environment)
	if (call === undefined) return ''

	if (RELEASE_CALL.test(call.command)) {
		return `${RELEASE_HINT}${RELEASE_FORM}${appended_note(call.command)}`
	}

	if (!HUMAN_MERGE_CALL.test(call.command)) return ''

	return `${merge_hint(hint_time(read_turn(call.transcript_path)))}${appended_note(call.command)}`
}

const PROMPT_SCHEMA = z.object({ prompt: z.string() })
const MERGE_TIME =
	" `<time>` is the transcript time of the person's line: a run without it is refused, and the refusal names it."

// The commands one of the person's lines asks for, in the form that passes.
function asked_commands(line: string): ReadonlyArray<string> {
	const pr_number = asked_number(line)
	const merge =
		pr_number === undefined
			? []
			: [`${HUMAN_MERGE_PREFIX}${String(pr_number)} --prompted-at <time>`]

	return is_release_line(line) ? [RELEASE, ...merge] : merge
}

function prompt_commands(prompt: string): ReadonlyArray<string> {
	const lines = own_words.whole_lines(prompt).map((line) => prompt_line(line))

	return [...new Set(lines.flatMap((line) => asked_commands(line)))]
}

function commands_note(commands: ReadonlyArray<string>): string {
	const listed = commands.map((command) => `\`${command}\``).join(' and ')
	const time = commands.some((command) => command.startsWith(HUMAN_MERGE_PREFIX)) ? MERGE_TIME : ''

	return `The person's line asks for ${listed}.${EXACT_FORM}${time}`
}

// **A grant line tells the session the exact command at prompt time** (joshuafolkken/kit#9937): a
// session left to spell it appends `2>&1` or `cd … &&`, and the exact-match grant refuses it. Only
// the person's own sessions are told; a launched run is never granted.
function prompt_hint(raw_payload: string, environment: HookContext['env']): string {
	const payload = PROMPT_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!payload.success || agent_session_role.is_launched(environment)) return ''
	const commands = prompt_commands(payload.data.prompt)

	return commands.length === 0 ? '' : commands_note(commands)
}

const person_instruction = { grants, hint, prompt_hint }

export { person_instruction }
