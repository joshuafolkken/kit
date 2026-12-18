import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { time_transcript_line, type Block } from '#scripts/time-runtime/time-transcript-line'

// The `Bash` commands a run's transcript tail already issued, parsed once here rather than in each
// rule that needs them. `prior-comment-read.ts` had this reading first; the
// scout gate needs the same "what did the run already run" question, so a second copy would be the
// clone `CLAUDE.md` prohibits. The delivery path sees only the raw tail — `delivered-rules.ts` names
// the reason a run's own calls are not handed to it — so the earlier calls are recovered by parsing
// that tail the same way `time-batch-guard.ts` does.

// A `tool_use` block that ran a shell command.
function is_bash_use(block: Block): boolean {
	return block.type === cost_blocks.TOOL_USE_TYPE && block.name === cost_blocks.BASH_TOOL
}

// The Bash commands one transcript line issued, empty for a line that parses to none.
function bash_commands_of(line: string): ReadonlyArray<string> {
	const parsed = time_transcript_line.parse_line(line)

	if (parsed === undefined) return []

	return parsed.blocks
		.filter((block) => is_bash_use(block))
		.map((block) => time_shell.bash_command(block.input))
}

// Every Bash command the tail holds, in the order they were issued.
function prior_bash_commands(tail: string): ReadonlyArray<string> {
	return tail.split('\n').flatMap((line) => bash_commands_of(line))
}

function blocks_of(text: string): ReadonlyArray<Block> {
	return time_transcript_line.parse_text(text).flatMap((line) => line.blocks)
}

// The blocks whose command `is_call` names.
function calls_of(
	blocks: ReadonlyArray<Block>,
	is_call: (command: string) => boolean,
): ReadonlyArray<Block> {
	return blocks.filter((block) => is_call(time_shell.bash_command(block.input)))
}

// **Whether a call `is_call` names answered with the `token` line** — the call and its own result
// paired off parsed blocks, so a transcript that merely quotes the command or the token does not
// count. An unreadable text reads as no answer.
function answered(text: string, is_call: (command: string) => boolean, token: string): boolean {
	const blocks = blocks_of(text)
	const call_ids = new Set(calls_of(blocks, is_call).map((block) => block.id))

	return blocks.some((block) => call_ids.has(block.result_id) && block.token_lines.includes(token))
}

// A result that ran: neither an error nor a hook's `⛔` refusal.
function is_success(result: Block | undefined): boolean {
	return result !== undefined && result.is_error !== true && result.refusal_guard === ''
}

// **The commands `is_call` names whose own result succeeded**, paired the way `answered` pairs
// them — a call refused by a hook, one that failed, or one with no result yet is left out.
function succeeded(text: string, is_call: (command: string) => boolean): ReadonlyArray<string> {
	const blocks = blocks_of(text)
	const results = new Map(blocks.map((block) => [block.result_id, block]))

	return calls_of(blocks, is_call)
		.filter((block) => is_bash_use(block) && is_success(results.get(block.id)))
		.map((block) => time_shell.bash_command(block.input))
}

const tail_commands = { answered, is_bash_use, prior_bash_commands, succeeded }

export { tail_commands }
