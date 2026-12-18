import { time_shell } from '#scripts/time-runtime/time-shell'
import { time_transcript_line, type Block } from '#scripts/time-runtime/time-transcript-line'
import { bash_triggers } from './bash-triggers'
import { tail_commands } from './tail-commands'

// The filings a turn made, read off the session transcript for the `Stop` hook's offer to file
// (`stop-guard.ts`). **No new predicate**: the filing is `bash_triggers.is_issue_filing`, reused
// verbatim. The filing cap is not this count — it is `issue:file`'s own step, per originating work item
// (`scripts/issue/issue-file-cap.ts`, joshuafolkken/kit#4750).
//
// **A guard-refused filing does not count.** Claude Code writes a denied call to the transcript as a
// `tool_use` block with an errored `tool_result` — the same exclusion `investigation-reads.ts` makes
// for a refused read. **Nor does one `issue:file` held itself**: a lint problem or an unacknowledged
// duplicate exits non-zero having filed nothing. The filing is counted only where its result did not
// fail.

interface TailFilings {
	// The `tool_use` id of every filing on the tail.
	filing_ids: Array<string>
	// The id of every result that came back as a failure — a guard refusal, or `issue:file` holding the
	// filing itself (a lint problem, an unacknowledged duplicate), which files nothing either, even
	// behind a pipe that hid its exit.
	failures: Set<string>
	// The id of every result that came back with the command done — a call still in hand, or one
	// launched in the background, has none.
	answered: Set<string>
	is_filing: FilingCommand
}

// A Bash command that files — `bash_triggers.is_issue_filing` unless the reader names its own.
type FilingCommand = (command: string) => boolean

function is_filing_use(block: Block, is_filing: FilingCommand): boolean {
	if (!tail_commands.is_bash_use(block)) return false

	return is_filing(time_shell.bash_command(block.input))
}

// `is_error` reports the Bash call, not the command in it: a piped filing exits with the pipe's last
// status, so the line `issue:file` holds a filing with (`status_icons.HOLD_ICON`) and josh's own
// failure line count too (`time-reported-failure.ts`). A background launch is answered at once while
// the filing still runs, so it is not counted as answered.
function is_failed(block: Block): boolean {
	return block.is_error === true || block.has_failure_line || block.has_hold_line
}

function collect_result(block: Block, found: TailFilings): void {
	if (is_failed(block)) found.failures.add(block.result_id)
	if (block.background_id === '') found.answered.add(block.result_id)
}

function collect_block(block: Block, found: TailFilings): void {
	if (block.result_id !== '') collect_result(block, found)
	if (is_filing_use(block, found.is_filing)) found.filing_ids.push(block.id)
}

function collect_line(line: string, found: TailFilings): void {
	const parsed = time_transcript_line.parse_line(line)

	if (parsed === undefined) return

	for (const block of parsed.blocks) collect_block(block, found)
}

function scan_tail(tail: string, is_filing: FilingCommand): TailFilings {
	const found: TailFilings = {
		filing_ids: [],
		failures: new Set<string>(),
		answered: new Set<string>(),
		is_filing,
	}

	for (const line of tail.split('\n')) collect_line(line, found)

	return found
}

// How many Issues the tail filed, counting only filings whose result did not fail.
function filing_count(tail: string): number {
	const { filing_ids, failures } = scan_tail(tail, bash_triggers.is_issue_filing)

	return filing_ids.filter((id) => !failures.has(id)).length
}

// How many filings on the text came back without failing — a call still in hand, with no result yet,
// is not counted. `is_filing` names what files (`unasked-filing.ts` counts `run:handoff … new` too).
function settled_count(text: string, is_filing: FilingCommand): number {
	const { filing_ids, failures, answered } = scan_tail(text, is_filing)

	return filing_ids.filter((id) => answered.has(id) && !failures.has(id)).length
}

// A person's prompt: a `user` line carrying no tool result. Tool results ride `user` lines too, so the
// absence of one is what marks the line as typed rather than returned.
function is_prompt_line(line: string): boolean {
	const parsed = time_transcript_line.parse_line(line)

	if (parsed?.type !== 'user') return false

	return parsed.blocks.every((block) => block.result_id === '')
}

// The tail from the last prompt on, so a filing an earlier turn made does not answer for this one.
// A tail with no prompt on it is returned whole.
function current_turn(tail: string): string {
	const lines = tail.split('\n')
	const start = lines.findLastIndex((line) => is_prompt_line(line))

	return lines.slice(Math.max(start, 0)).join('\n')
}

// How many Issues this turn has filed — `filing_count` read over `current_turn`.
function turn_filing_count(tail: string): number {
	return filing_count(current_turn(tail))
}

const turn_filings = {
	current_turn,
	filing_count,
	is_prompt_line,
	settled_count,
	turn_filing_count,
}

export { turn_filings }
