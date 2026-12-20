import { agent_event } from '#scripts/agent/agent-event'
import { cost_blocks } from '#scripts/cost-runtime/cost-blocks'
import { issue_cite } from '#scripts/issue/issue-cite'
import { issue_human_stops_labelled } from '#scripts/issue/issue-human-stops-labelled'
import {
	NEEDS_DECISION_LABEL,
	RUN_MANUAL_LABEL,
	RUN_STALLED_LABEL,
} from '#scripts/issue/issue-labels'
import { json_value } from '#scripts/lib/json-value'
import { transcript_record, type TranscriptBlock } from '#scripts/lib/transcript-record'
import { bash_triggers } from '#scripts/rules/bash-triggers'
import { lane_park } from '#scripts/rules/lane-park'
import { shell_segments } from '#scripts/rules/shell-segments'
import { stop_decision } from '#scripts/rules/stop-decision'
import type { RunCarry } from '#scripts/run/carry/run-carry'
import { run_ending } from '#scripts/run/ending/run-ending'
import { run_stalled, type StallCause } from '#scripts/run/park/run-stalled'
import { run_ship_detach } from '#scripts/run/ship/run-ship-detach'
import { time_josh_names } from '#scripts/time-runtime/time-josh-names'
import { time_shell } from '#scripts/time-runtime/time-shell'
import { z } from 'zod'
import { run_merge } from './run-merge'
import { run_merge_prose, type ParkReason } from './run-merge-prose'

const HOOK_CONFIRMATION = '📱 stop:guard sent the confirmation notify ('
const INPUT_SCHEMA = z.object({ command: z.string() })
// joshuafolkken/kit#10004: the child marks why it stopped on a line of its own (`fullrun-lane.md`), not
// in free prose; a message without the mark is a mechanical stop — retried, never merged. The message is
// NFKC-normalized first, so a full-width colon or space still reads as the mark.
const AWAITING_CONFIRMATION = /^停止:[ \t]*確認待ち[ \t]*$/mu
const PERSON_WORK = /^停止:[ \t]*人の作業[ \t]*$/mu

function has_mark(mark: RegExp, message: string): boolean {
	return mark.test(message.normalize('NFKC'))
}

const COMMAND_SCHEMA = z.looseObject({
	type: z.literal('item.completed'),
	item: z.looseObject({
		type: z.literal('command_execution'),
		command: z.string(),
		exit_code: z.literal(0),
		aggregated_output: z.string().optional(),
	}),
})

function confirms(line: string): boolean {
	if (line.startsWith(HOOK_CONFIRMATION)) return true
	const command = COMMAND_SCHEMA.safeParse(json_value.parse_or_undefined(line))

	return command.success && lane_park.is_confirmation_notify(command.data.item.command)
}

function asks(message: string): boolean {
	return has_mark(AWAITING_CONFIRMATION, message) || stop_decision.contains_question(message)
}

function successful_last(command: string): string | undefined {
	const joined = shell_segments.joined_continuations(command)
	const plain = time_shell.blanked(joined)
	if (plain === undefined || plain.includes('\n')) return undefined
	const comment = plain.search(/(?:^|[\s;|&])#/u)
	const end = comment === -1 ? joined.length : comment
	const syntax = plain.slice(0, end)

	if (/[;|&\n]/u.test(syntax.replaceAll('&&', ''))) return undefined

	return shell_segments.quote_aware_commands_of(joined.slice(0, end)).at(-1)
}

function is_entry(command: string): boolean {
	for (let next = command; next !== '';) {
		const last = successful_last(next) ?? ''
		const script = bash_triggers.shell_script_of(last)

		if (script === undefined) {
			return time_josh_names.josh_command_of_segment(time_shell.unquoted(last)) === 'josh run:entry'
		}

		next = script
	}

	return false
}

function entry_ids(latest: string): ReadonlySet<string> {
	const records = latest.split('\n').flatMap((line) => transcript_record.parse(line) ?? [])
	const calls = records
		.filter((record) => record.type === 'assistant')
		.flatMap((record) => transcript_record.tool_calls_of(record))
	const entries = calls.filter(
		(block) =>
			block.name === 'Bash' && is_entry(INPUT_SCHEMA.safeParse(block.input).data?.command ?? ''),
	)

	return new Set(entries.flatMap((block) => block.id ?? []))
}

function is_entry_result(block: TranscriptBlock | undefined, ids: ReadonlySet<string>): boolean {
	return (
		block?.type === transcript_record.TOOL_RESULT_TYPE &&
		block.is_error !== true &&
		ids.has(block.tool_use_id ?? '')
	)
}

function claude_output(line: string, ids: ReadonlySet<string>): string {
	const record = transcript_record.parse(line)
	if (record?.type !== 'user') return ''
	const blocks = transcript_record.blocks_of(record)

	return cost_blocks
		.parse_line(line)
		.filter((_block, index) => is_entry_result(blocks[index], ids))
		.map((block) => block.text)
		.join('\n')
}

function tool_output(line: string, ids: ReadonlySet<string>): string {
	const command = COMMAND_SCHEMA.safeParse(json_value.parse_or_undefined(line))
	if (!command.success) return claude_output(line, ids)

	return is_entry(command.data.item.command) ? (command.data.item.aggregated_output ?? '') : ''
}

function unfinished(latest: string, message: string): StallCause {
	const ids = entry_ids(latest)
	const outputs = latest
		.split('\n')
		.map((line) => tool_output(line, ids))
		.join('\n')
	const resumes = [...outputs.matchAll(/^entry [^\n]+ — resume: ([\w-]+)$/gmu)]

	return resumes.at(-1)?.[1] === 'handed-off'
		? run_stalled.STALE_HANDOFF
		: run_stalled.session_unfinished(message)
}

// A stop with no question but only a person's work left (joshuafolkken/kit#9807) → `run:manual`, so
// the board does not offer a retry that would stop at the same place.
// A stale hand-off still resumes by a retry, so it outranks the person's work.
function unasked(latest: string, message: string): StallCause {
	const ended = unfinished(latest, message)

	if (ended === run_stalled.STALE_HANDOFF || !has_mark(PERSON_WORK, message)) return ended

	return { short: RUN_MANUAL_LABEL, why: message }
}

// The same fallback judges both the park and its event. Restrict it to the latest launch so an
// earlier session's unanswered question cannot turn a later mechanical failure into a decision.
function judged(transcript: string): StallCause {
	const latest = run_ship_detach.last_launch(transcript)
	const message = agent_event.read(latest).last_message ?? ''
	const is_confirmed = latest.split('\n').some((line) => confirms(line))

	if (!is_confirmed && !asks(message)) return unasked(latest, message)

	return {
		short: NEEDS_DECISION_LABEL,
		why: message || 'The child sent a confirmation notification.',
	}
}

function cause(output: string | undefined): StallCause {
	const transcript = output === undefined ? undefined : run_ending.read_transcript(output)

	return transcript === undefined ? run_stalled.SESSION_UNFINISHED : judged(transcript)
}

// A question for a person: no ship cause overrides it. A person's work does not outrank an ended
// ship's mechanical stop, which a retry can still fix (joshuafolkken/kit#9807).
function is_question(short: string | undefined): boolean {
	return short === NEEDS_DECISION_LABEL
}

// A stop left to a person — a decision or a person's work — is not a failure: no failure count and no
// guard trip.
function is_decision(short: string | undefined): boolean {
	return is_question(short) || short === RUN_MANUAL_LABEL
}

function park_event(child: string, short: string): string {
	return is_decision(short)
		? `${issue_cite.plain_for('program', child)} parked (${short})`
		: run_stalled.park_event(child, short)
}

// A self-parked child's event: `parked (<label>)` for the first park label it carries, so a reader
// can tell a person's stop from a mechanism's (`lane-breakdown-pause.ts`); a bare `parked` without one.
function parked_event(child: string, labels: ReadonlyArray<string>): string {
	const label = labels.find(
		(name) => name === RUN_STALLED_LABEL || issue_human_stops_labelled.labels().has(name),
	)
	const cite = issue_cite.plain_for('program', child)

	return label === undefined ? `${cite} parked` : `${cite} parked (${label})`
}

function park_options(
	judgment: StallCause,
	reason: ParkReason,
): { label: string; comment: string } {
	if (judgment.short === RUN_MANUAL_LABEL) {
		return { label: RUN_MANUAL_LABEL, comment: run_merge_prose.manual_comment(judgment.why) }
	}

	return is_decision(judgment.short)
		? { label: NEEDS_DECISION_LABEL, comment: run_merge_prose.decision_comment(judgment.why) }
		: { label: RUN_STALLED_LABEL, comment: run_merge_prose.park_comment(reason) }
}

function is_guard_tripped(short: string, carry: RunCarry | undefined): boolean {
	if (is_decision(short)) return false

	return carry !== undefined && run_merge.is_guard_tripped(carry.failures)
}

const run_merge_decision = {
	cause,
	is_decision,
	is_guard_tripped,
	is_question,
	park_event,
	park_options,
	parked_event,
}

export { run_merge_decision }
