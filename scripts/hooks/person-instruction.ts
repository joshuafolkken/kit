import { existsSync } from 'node:fs'
import { agent_session_role } from '#scripts/agent/agent-session-role'
import { pr_human_merge_spelling } from '#scripts/followup/pr-human-merge-spelling'
import { issue_cite } from '#scripts/issue/issue-cite'
import { json_value } from '#scripts/lib/json-value'
import { last_prompt } from '#scripts/rules/last-prompt'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { z } from 'zod'
import type { HookContext } from './hook-context'

// **A shared-state command the person instructs in their own prompt runs on the main line.** A
// consultation shell refuses every shared-state write (`implementation-shell-deny.ts`); some of them
// are a person's decision by design, and the person typing the command as a whole line of this turn's
// prompt is that decision, the same as typing it in a terminal. A run never decides one.
//
// Only the person's main line is granted: a call carrying `agent_id` is a subagent's, and a session a
// kit launcher started (`agent_session_role.is_launched`) is a run's. Only the prompt that opened
// this turn grants, when the person typed it (`last_prompt.turn_prompt`): a skill body, a task
// notice or a subagent's hand-back is not the person, and an earlier turn's line does not carry over.
// The line must be the whole line, so a question quoting the command grants nothing.

// The prompt line a command needs, or `undefined` when the entry does not cover the command.
type Instruction = (command: string) => string | undefined

const RELEASE = 'pnpm josh release'

// `josh release` publishes, which a person decides (`docs/maintainers/release.md`). Only the bare
// command: its `--dry-run` passes as a read (`josh-commands-versioning.ts`).
function release_line(command: string): string | undefined {
	return command === RELEASE ? RELEASE : undefined
}

const HUMAN_MERGE_PREFIX = `pnpm josh ${pr_human_merge_spelling.COMMAND} `

// A `needs-human-merge` wait ends with the person merging (`followup-human-merge.ts`); their
// `merge #<N>` line is that merge, for the one PR it names. The command pins the head the session
// showed them and merges only a kit lane's PR (`pr-human-merge.ts`), so the number is all the line
// must match.
function human_merge_line(command: string): string | undefined {
	if (!command.startsWith(HUMAN_MERGE_PREFIX)) return undefined
	const request = pr_human_merge_spelling.parse(command.slice(HUMAN_MERGE_PREFIX.length))

	return request === undefined
		? undefined
		: `merge ${issue_cite.plain_for('program', request.pr_number)}`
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

// The lines of the prompt the person opened this turn with, each trimmed; none when it is unread.
function turn_lines(transcript_path: string): ReadonlyArray<string> {
	if (!existsSync(transcript_path)) return []
	const tail = transcript_tail.read_tail(transcript_path)
	const prompt = last_prompt.turn_prompt(last_prompt.prompt_reach(tail, transcript_path))

	return prompt.split('\n').map((line) => line.trim())
}

function needed_line(command: string): string | undefined {
	return INSTRUCTIONS.map((line_for) => line_for(command)).find((line) => line !== undefined)
}

// Whether the call is a command the person instructed this turn, on their main line.
function grants(raw_payload: string, environment: HookContext['env']): boolean {
	const call = MAIN_LINE_SCHEMA.safeParse(json_value.parse_or_undefined(raw_payload))
	if (!call.success || agent_session_role.is_launched(environment)) return false
	const needed = needed_line(normalized(time_shell.bash_command(call.data.tool_input)))

	return needed !== undefined && turn_lines(call.data.transcript_path).includes(needed)
}

const person_instruction = { grants }

export { person_instruction }
