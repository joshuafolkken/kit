import { read_window } from '#scripts/delegation/read-window'
import type { HookContext } from '#scripts/hooks/hook-context'
import { lane_child_marker } from '#scripts/lane/lane-child-marker'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'

// A dispatched lane child's whole `Read` of a spilled Bash result is narrowed to its first lines with
// a `limit` (joshuafolkken/kit#5040, joshuafolkken/kit#9535). The harness's own spill message says
// "read it with Read", so a refusal only made the run reissue the call; the rewrite keeps the narrowing
// without the round trip. The reason is delivered only where the rewrite cannot reach the call.
//
// **The spill is the largest single result a cut session carries.** A Bash result over the harness cap
// is saved to `tool-results/<id>.txt` and previewed; reading that file back whole put 10,000–18,000
// characters into the context in one call, 10–40% of a cut session's tool results. A `grep` or
// `sed -n` over the same file reads only the lines the run needs.
//
// **Lane children only, every occurrence.** The cut that the context growth triggers is a lane
// child's; a person in an interactive session keeps the whole read. A paginated `Read` (an `offset` or
// a `limit`) is already narrowed and passes.

const SPILLED_RESULT = /\/tool-results\/[^/]+\.txt$/u

function read_input(call: GuardedCall): Record<string, unknown> | undefined {
	if (call.name !== 'Read' || !json_value.is_record(call.input)) return undefined

	return call.input
}

function reads_spilled_result(input: Record<string, unknown>): boolean {
	const { file_path } = input

	return typeof file_path === 'string' && SPILLED_RESULT.test(file_path)
}

function is_paginated(input: Record<string, unknown>): boolean {
	return input['offset'] !== undefined || input['limit'] !== undefined
}

// The occasion the rule governs: any `Read` of a spilled result, whole or narrowed.
function reaches_spilled_result(call: GuardedCall): boolean {
	const input = read_input(call)

	return input !== undefined && reads_spilled_result(input)
}

// Keeping the rule: the spilled result read with a page, never whole.
function keeps_narrowed_read(call: GuardedCall): boolean {
	const input = read_input(call)

	return input !== undefined && reads_spilled_result(input) && is_paginated(input)
}

function is_whole_spilled_read(call: GuardedCall, context: HookContext): boolean {
	if (!reaches_spilled_result(call) || keeps_narrowed_read(call)) return false

	return lane_child_marker.is_child_of(context.cwd, context.env)
}

// The share of a spilled result one narrowed `Read` returns — about a screen of output.
const SPILL_READ_BYTES = 4096

function spilled_read_input(
	call: GuardedCall,
	_tail: () => string,
	context: HookContext,
): Record<string, unknown> | undefined {
	const input = read_input(call)

	if (input === undefined || !is_whole_spilled_read(call, context)) return undefined

	const window = read_window.window_of(String(input['file_path']), SPILL_READ_BYTES)

	return window === undefined ? undefined : read_window.limited_input(input, window)
}

const LANE_SPILLED_READ_NOTE =
	'ℹ lane child reading a spilled Bash result: the `Read` of `tool-results/<id>.txt` was given a `limit` ' +
	'(the first lines that fit in 4 KB), so the overflow does not fill the context the cut is measured on. ' +
	'Read on with `offset`, or `grep -n <pattern> <path>` for the lines you need.'

const LANE_SPILLED_READ_REASON =
	'⛔ lane child reading a spilled Bash result whole: `tool-results/<id>.txt` is the output that ' +
	'overflowed the cap, and reading it back whole fills the context the cut is measured on. Read only ' +
	'the lines you need: `grep -n <pattern> <path>` or `sed -n <from>,<to>p <path>`. ' +
	'Refused on every occurrence.'

// The row itself, so `delivered-rules.ts` spreads one entry; the shape is `lane-direct-tool.ts`'s, with
// the narrowed read as its compliance call.
const ROW = {
	id: 'lane-spilled-read',
	is_trigger: is_whole_spilled_read,
	reason: LANE_SPILLED_READ_REASON,
	decide: (): boolean => true,
	keeps: keeps_narrowed_read,
	reaches: reaches_spilled_result,
	rewrite: spilled_read_input,
	rewrite_note: LANE_SPILLED_READ_NOTE,
	about: {
		title: 'Lane child reading a spilled Bash result whole',
		brief:
			'a lane `Read` of a whole `tool-results/<id>.txt` → `grep -n <pattern> <path>` or `sed -n <from>,<to>p <path>`',
		topic: '`prompts/collaboration-workflow/output-bounds.md`',
		fires:
			"a dispatched lane child's `Read` of a `tool-results/<id>.txt` file with no `offset` or `limit` — rewritten with a `limit`. Every occurrence",
		quiet: 'not a lane child, another file, or a paginated `Read`',
	},
}

const lane_spilled_read = {
	LANE_SPILLED_READ_NOTE,
	LANE_SPILLED_READ_REASON,
	ROW,
	SPILL_READ_BYTES,
	is_whole_spilled_read,
	keeps_narrowed_read,
	reaches_spilled_result,
	spilled_read_input,
}

export { lane_spilled_read }
