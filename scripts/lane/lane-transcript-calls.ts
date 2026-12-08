import { createHash } from 'node:crypto'
import { hook_ledger } from '#scripts/hooks/hook-ledger'
import { transcript_record, type TranscriptBlock } from '#scripts/lib/transcript-record'
import { review_prompt_level } from '#scripts/review/review-prompt-level'
import { z } from 'zod'

// One lane session's transcript reduced to its tool calls: each `tool_use` an `assistant` line carries,
// joined by its id to the `tool_result` a later `user` line carries, so `josh lane:stats` can time a
// call as the gap between the two lines (joshuafolkken/kit#4418).
//
// **A backgrounded call is kept but not timed.** Its result line is the immediate "running in the
// background" notice, so the gap measures nothing the run waited on; `duration_ms` is `undefined` for
// it, as for a call whose result never arrived (an interrupted turn).
//
// **The tool's name is kept** (`Bash`, `Edit`, …), so `josh lane:value edit` can time the edits apart
// from the shell calls, **and so is its lane** — the transcript directory every session of one lane
// (its child, its ship reviewer) writes under — so a per-lane value divides by lanes, not sessions
// (joshuafolkken/kit#4630).
//
// **A subagent call keeps its agent type and model** — `subagent_type`, the harness's
// `general-purpose` when absent, and `model` when named — so the implement's subagent time splits by
// the agent dispatched (joshuafolkken/kit#5297). **A review's pass and level are kept too** — the
// interaction review by its brief's path or block, the round-2 verification pass by its prompt's words
// (`run-ship-review.ts`), and the level when the prompt opens with it — so `josh lane:breakdown` tells
// the reviews apart (joshuafolkken/kit#5539); the prompt itself is not kept. **A call's `file_path` is
// kept**, so the implement's read can count the files it read (joshuafolkken/kit#6188).

interface Subagent {
	type: string
	model: string | undefined
	level?: string | undefined
	pass?: string | undefined
}

interface ToolCall {
	session_id: string
	lane: string
	started_ms: number
	duration_ms: number | undefined
	tool: string | undefined
	background: boolean
	command: string | undefined
	subagent: Subagent | undefined
	output: string
	file_path?: string | undefined
	// The opening the hook ledger keeps for this call (`hook_ledger.command_of`), so `josh hook:ledger`
	// matches a refusal to its retry whatever field the tool carries.
	head?: string | undefined
	// A digest of the whole input, so `josh hook:ledger` tells a re-issue that added an argument from
	// the same call made again.
	input_key?: string | undefined
	// The result's `is_error`: a refused or failed call; `undefined` for one whose result never arrived.
	is_error?: boolean | undefined
}

interface ToolUse {
	started_ms: number
	tool: string | undefined
	background: boolean
	command: string | undefined
	subagent: Subagent | undefined
	file_path: string | undefined
	head: string
	input_key: string
}

interface ToolResult {
	ended_ms: number
	output: string
	is_error: boolean
}

interface TextPart {
	text?: string | null | undefined
}

function join_parts(parts: ReadonlyArray<TextPart>): string {
	return parts.map((part) => part.text ?? '').join('\n')
}

interface RawInput {
	command?: unknown
	run_in_background?: unknown
	subagent_type?: unknown
	model?: unknown
	prompt?: unknown
	file_path?: unknown
	pattern?: unknown
	url?: unknown
}

interface CallInput {
	background: boolean
	command: string | undefined
	subagent: Subagent
	file_path: string | undefined
	head: string
	input_key: string
}

const SUBAGENT_TOOLS: ReadonlySet<string> = new Set(['Agent', 'Task'])
const GENERAL_PURPOSE = 'general-purpose'
const INPUT_DIGEST = 'sha256'
const COSMETIC_FIELDS: ReadonlySet<string> = new Set(['description', 'timeout'])
// The words each pass's prompt carries: the interaction brief's path or block, the round-2 prompt's lead.
const INTERACTION_MARKERS: ReadonlyArray<string> = [
	'review-brief-interaction-',
	'## Interaction review',
]
const ROUND_TWO_MARKERS: ReadonlyArray<string> = ['round-2 verification pass']
const PASS_MARKERS: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
	[INTERACTION_MARKERS, 'interaction'],
	[ROUND_TWO_MARKERS, 'round 2'],
]

function string_or_undefined(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined
}

// A named string, `undefined` for an empty or non-string one.
function named(value: unknown): string | undefined {
	return value === '' ? undefined : string_or_undefined(value)
}

// The level a review brief or a reviewer launch prompt opens with, `undefined` for a prompt that opens
// otherwise.
function level_of(prompt: string): string | undefined {
	const [first = ''] = prompt.split('\n', 1)

	return review_prompt_level.level_of(first.trim())
}

function pass_of(prompt: string): string | undefined {
	return PASS_MARKERS.find(([markers]) => markers.some((marker) => prompt.includes(marker)))?.[1]
}

// A review's level and pass, read off the prompt a subagent call carries.
function brief_of(value: unknown): Pick<Subagent, 'level' | 'pass'> {
	const prompt = string_or_undefined(value) ?? ''

	return { level: level_of(prompt), pass: pass_of(prompt) }
}

function subagent_of(input: RawInput | null | undefined): Subagent {
	return {
		type: named(input?.subagent_type) ?? GENERAL_PURPOSE,
		model: named(input?.model),
		...brief_of(input?.prompt),
	}
}

// The fields that only label or bound a call are left out, so a re-issue that reworded its
// description is still the same call made again.
function input_key_of(input: RawInput | null | undefined): string {
	const kept = Object.entries(input ?? {}).filter(([key]) => !COSMETIC_FIELDS.has(key))

	return createHash(INPUT_DIGEST).update(JSON.stringify(kept)).digest('hex')
}

function to_input(input: RawInput | null | undefined): CallInput {
	return {
		background: input?.run_in_background === true,
		command: string_or_undefined(input?.command),
		subagent: subagent_of(input),
		file_path: string_or_undefined(input?.file_path),
		head: hook_ledger.command_of(input),
		input_key: input_key_of(input),
	}
}

const TEXT_PARTS_SCHEMA = z.array(z.object({ text: z.string().nullish() }))
const INPUT_SCHEMA = z
	.object({
		command: z.unknown(),
		run_in_background: z.unknown(),
		subagent_type: z.unknown(),
		model: z.unknown(),
		prompt: z.unknown(),
		file_path: z.unknown(),
		pattern: z.unknown(),
		url: z.unknown(),
	})
	.partial()
	// Every other field is kept for the input's digest.
	.loose()

type Block = TranscriptBlock

// A result's text: a string, or the text parts of a block list; anything else reads as no output.
function output_of(content: unknown): string {
	if (typeof content === 'string') return content

	const parts = TEXT_PARTS_SCHEMA.safeParse(content)

	return parts.success ? join_parts(parts.data) : ''
}

// A line's time in ms; `NaN` for a missing or unreadable timestamp, which `record_line` skips.
function timestamp_of(timestamp: string | null | undefined): number {
	return Date.parse(timestamp ?? '')
}

interface Pairs {
	uses: Map<string, ToolUse>
	results: Map<string, ToolResult>
}

// The agent a subagent call dispatched; any other tool's input names none.
function subagent_in(tool: string | undefined, input: CallInput): Subagent | undefined {
	return SUBAGENT_TOOLS.has(tool ?? '') ? input.subagent : undefined
}

function record_use(pairs: Pairs, block: Block, started_ms: number): void {
	if (block.type !== transcript_record.TOOL_USE_TYPE || !block.id) return

	const tool = block.name ?? undefined
	const input = to_input(INPUT_SCHEMA.safeParse(block.input).data)

	pairs.uses.set(block.id, { started_ms, tool, ...input, subagent: subagent_in(tool, input) })
}

function record_result(pairs: Pairs, block: Block, ended_ms: number): void {
	if (block.type !== transcript_record.TOOL_RESULT_TYPE || !block.tool_use_id) return

	pairs.results.set(block.tool_use_id, {
		ended_ms,
		output: output_of(block.content),
		is_error: block.is_error === true,
	})
}

function record_line(pairs: Pairs, line: string): void {
	const record = transcript_record.parse(line)
	const timestamp = record ? timestamp_of(record.timestamp) : NaN

	if (!record || Number.isNaN(timestamp)) return

	for (const block of transcript_record.blocks_of(record)) {
		record_use(pairs, block, timestamp)
		record_result(pairs, block, timestamp)
	}
}

// The transcript a call was read from: its session, and the lane that session belongs to.
type CallSource = Pick<ToolCall, 'session_id' | 'lane'>

// A call whose result never arrived reads as no output, and neither failed nor went through.
function outcome_of(result: ToolResult | undefined): Pick<ToolCall, 'output' | 'is_error'> {
	return { output: result?.output ?? '', is_error: result?.is_error }
}

function to_call(source: CallSource, use: ToolUse, result: ToolResult | undefined): ToolCall {
	const is_timed = result !== undefined && !use.background

	return {
		...source,
		started_ms: use.started_ms,
		duration_ms: is_timed ? result.ended_ms - use.started_ms : undefined,
		tool: use.tool,
		background: use.background,
		command: use.command,
		subagent: use.subagent,
		file_path: use.file_path,
		head: use.head,
		input_key: use.input_key,
		...outcome_of(result),
	}
}

// Every tool call `raw` — one transcript's text — records, in the order the calls were made.
function parse(source: CallSource, raw: string): Array<ToolCall> {
	const pairs: Pairs = { uses: new Map(), results: new Map() }
	const lines = raw.split('\n')

	for (const line of lines) record_line(pairs, line)

	return [...pairs.uses].map(([id, use]) => to_call(source, use, pairs.results.get(id)))
}

const lane_transcript_calls = { INTERACTION_MARKERS, ROUND_TWO_MARKERS, parse }

export type { Subagent, ToolCall }
export { lane_transcript_calls }
