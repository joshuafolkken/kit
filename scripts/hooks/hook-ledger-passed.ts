import { readFile } from 'node:fs/promises'
import { lane_transcript_calls, type ToolCall } from '#scripts/lane/lane-transcript-calls'
import { bounded_pool } from '#scripts/lib/bounded-pool'
import { error_text } from '#scripts/lib/error-message'
import { implementation_cut } from '#scripts/rules/implementation-cut'
import { time_batch_guard } from '#scripts/time-runtime/time-batch-guard'
import { hook_ledger } from './hook-ledger'
import type { LedgerLine } from './hook-ledger-read'

// The refusals `josh hook:ledger` reads as wrong: the refused call itself went through, unchanged, as
// the session's next call that did (joshuafolkken/kit#6664, #9536).
//
// **The refused call is found in its session's transcript** by its tool and the head the ledger keeps
// (`hook_ledger.command_of`, which the transcript reader applies to every call too) — the last such
// call that failed before the refusal was written, the ledger carrying no tool-use id. **What went
// through next decides**: the same tool with the same whole input (`ToolCall.input_key`) is the
// refusal overridden; a re-issue that added an argument, or any other call first (meeting what the
// refusal asked for), is the refusal obeyed.

const SESSION_READS = 8
// A rule whose refused call is meant to go through unchanged: the implementation-phase cut passes the
// reissued edit inside its window by design (`implementation-cut.ts` → `REISSUE_WINDOW_MS`), so that
// pass is no wrong refusal. The batching guard's refusal tells the dependent call to reissue it
// unchanged (`time-batch-guard.ts` → `is_reissued_refusal`), so it is the same. The cut under its row
// id (joshuafolkken/kit#9893) and the prose older lines carry; the batching rule's name is its row id
// either way.
const REISSUED_BY_DESIGN: ReadonlySet<string> = new Set([
	implementation_cut.ROW.id,
	hook_ledger.rule_of(implementation_cut.IMPLEMENTATION_CUT_REASON),
	time_batch_guard.ROW_ID,
])

// A session whose transcript is gone, or was never named, reads as no calls.
async function calls_of(session: string): Promise<ReadonlyArray<ToolCall>> {
	try {
		const raw = await readFile(session, 'utf8')

		return lane_transcript_calls.parse({ session_id: session, lane: '' }, raw)
	} catch (error) {
		error_text.trace_swallowed('hook_ledger_passed.calls_of', error)

		return []
	}
}

function is_refused_call(line: LedgerLine, call: ToolCall, refused_ms: number): boolean {
	return (
		call.started_ms <= refused_ms &&
		call.is_error === true &&
		call.tool === line.tool &&
		call.head === line.command
	)
}

function went_through(line: LedgerLine, calls: ReadonlyArray<ToolCall>): boolean {
	const refused_ms = Date.parse(line.at)
	const index = calls.findLastIndex((call) => is_refused_call(line, call, refused_ms))
	const refused = calls[index]
	const next = calls.slice(index + 1).find((call) => call.is_error === false)

	if (refused === undefined || next === undefined) return false

	return next.tool === refused.tool && next.input_key === refused.input_key
}

// One session's refusals that went through as they were; its calls are dropped once it is reduced.
async function passed_in(
	session: string,
	lines: ReadonlyArray<LedgerLine>,
): Promise<ReadonlyArray<LedgerLine>> {
	const calls = await calls_of(session)

	return lines.filter(
		(line) =>
			line.session === session && !REISSUED_BY_DESIGN.has(line.rule) && went_through(line, calls),
	)
}

// Transcripts are read a few at a time, so a long period neither holds every session's calls at once
// nor runs out of file descriptors (a failed read would count as no calls). A demoted rule's notice
// is no refusal — its call ran without failing — so it is never matched.
async function read_passed(lines: ReadonlyArray<LedgerLine>): Promise<ReadonlySet<LedgerLine>> {
	const refusals = lines.filter((line) => !line.is_notice)
	const sessions = [...new Set(refusals.map((line) => line.session))].filter(Boolean)
	const passed = await bounded_pool.bounded_map(
		sessions,
		SESSION_READS,
		async (session) => await passed_in(session, refusals),
	)

	return new Set(passed.flat())
}

const hook_ledger_passed = { read_passed, went_through }

export { hook_ledger_passed }
