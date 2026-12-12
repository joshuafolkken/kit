import { large_read_rewrite } from '#scripts/delegation/large-read-guard'
import { hook_context, type HookContext } from '#scripts/hooks/hook-context'
import { hook_decision } from '#scripts/josh/hook-decision'
import { json_value } from '#scripts/lib/json-value'
import type { GuardedCall } from '#scripts/time-runtime/time-batch-guard'
import { time_hook_transcript } from '#scripts/time-runtime/time-hook-transcript'
import { transcript_tail } from '#scripts/time-runtime/transcript-tail'
import { delivered_rules, type DeliveredRule } from './delivered-rules'
import { guard_remedy } from './guard-remedy'

// The call a `PreToolUse` hook runs in place of a mechanically fixable refusal (joshuafolkken/kit#3920).
// Each row `guard-remedy.ts` classes as a rewrite gets the call in turn, so one line that both pipes a
// check and reads a body is made right by both rows; the large-read rewrite (joshuafolkken/kit#9535)
// follows once the guards have judged that call. A row's rewrite is the rule guard's delivery, so the
// rule guard's switch turns the rows off; the large-read rewrite keeps its own switch.

interface Rewritten {
	input: Record<string, unknown>
	note: string
}

type Rewriter = (
	call: GuardedCall,
	tail: () => string,
	context: HookContext,
) => Rewritten | undefined

interface RuleRewrite {
	// The payload carrying the rewritten input, which the guards judge in place of the typed one.
	payload: string
	input: Record<string, unknown>
	// The notes of the rows that rewrote, in row order.
	note: string
}

interface Folded {
	input: Record<string, unknown>
	notes: ReadonlyArray<string>
}

const REWRITING_RULES: ReadonlyArray<DeliveredRule> = delivered_rules.DELIVERED_RULES.filter(
	(rule) => guard_remedy.is_rewrite(rule.id) && rule.rewrite !== undefined,
)

const NOTE_SEPARATOR = '\n\n'

// **A tail that cannot be read is an empty one**, as every guard fails open (`hook-decision.ts`): a
// throw here would end the hook before any guard judged the call.
function read_payload_tail(raw_payload: string): string {
	try {
		const payload = hook_decision.parse_hook_payload(raw_payload)

		return payload
			? transcript_tail.read_tail(
					time_hook_transcript.transcript_of(payload.transcript_path, payload.agent_id),
				)
			: ''
	} catch {
		return ''
	}
}

function tail_reader(raw_payload: string): () => string {
	const cache: { tail?: string } = {}

	return function tail(): string {
		cache.tail ??= read_payload_tail(raw_payload)

		return cache.tail
	}
}

// The delivered row as a rewriter: its input beside its fixed note.
function row_rewriter(rule: DeliveredRule): Rewriter {
	return function rewrite_row(call, tail, context): Rewritten | undefined {
		if (!delivered_rules.is_enabled()) return undefined

		const input = rule.rewrite?.(call, tail, context)

		return input === undefined ? undefined : { input, note: rule.rewrite_note ?? '' }
	}
}

const ROW_REWRITERS: ReadonlyArray<Rewriter> = REWRITING_RULES.map((rule) => row_rewriter(rule))

// **The large-read `limit` comes after the guards' verdict.** It caps what a read returns rather than
// correcting the call, so the guards judge the whole read as typed: a `limit` added first would read
// as a paginated read to the duplicate-read guard and pass an unchanged re-read. It also comes after
// the rows, so a narrowed spilled read is not narrowed again.
const AFTER_VERDICT_REWRITERS: ReadonlyArray<Rewriter> = [large_read_rewrite]

function fold(
	rewriters: ReadonlyArray<Rewriter>,
	call: { name: string; input: Record<string, unknown> },
	tail: () => string,
	context: HookContext,
): Folded {
	const folded: Folded = { input: call.input, notes: [] }

	for (const rewriter of rewriters) {
		const rewritten = rewriter({ name: call.name, input: folded.input }, tail, context)

		if (rewritten === undefined) {
			continue
		}

		folded.input = rewritten.input
		folded.notes = [...folded.notes, rewritten.note]
	}

	return folded
}

// The typed call, beside the whole payload its rewrite is spread back into.
interface TypedPayload {
	fields: Record<string, unknown>
	name: string
	input: Record<string, unknown>
}

function typed_payload(raw_payload: string): TypedPayload | undefined {
	const fields = json_value.parse_or_undefined(raw_payload)

	if (!json_value.is_record(fields)) return undefined

	const input = fields['tool_input']

	return json_value.is_record(input)
		? { fields, name: String(fields['tool_name']), input }
		: undefined
}

// The payload folded through `rewriters`, its notes after the `earlier` ones a previous fold left.
function rewrite_with(
	rewriters: ReadonlyArray<Rewriter>,
	raw_payload: string,
	context: HookContext,
	earlier: ReadonlyArray<string> = [],
): RuleRewrite | undefined {
	const typed = typed_payload(raw_payload)

	if (typed === undefined) return undefined

	const folded = fold(rewriters, typed, tail_reader(raw_payload), context)
	const notes = [...earlier, ...folded.notes]

	if (notes.length === 0) return undefined

	const { input } = folded

	return {
		payload: JSON.stringify({ ...typed.fields, tool_input: input }),
		input,
		note: notes.join(NOTE_SEPARATOR),
	}
}

// The call the guards judge: the rows' rewrites. The rows read the cwd and environment from
// `context`, never off the process.
function rewrite(
	raw_payload: string,
	context: HookContext = hook_context.from_process(),
): RuleRewrite | undefined {
	return rewrite_with(ROW_REWRITERS, raw_payload, context)
}

// The call that runs once the guards let `judged_payload` through: the rows' rewrite with the
// large-read `limit` folded on top, or the rows' rewrite alone.
function after_verdict(
	judged_payload: string,
	rows: RuleRewrite | undefined,
	context: HookContext = hook_context.from_process(),
): RuleRewrite | undefined {
	const earlier = rows === undefined ? [] : [rows.note]

	return rewrite_with(AFTER_VERDICT_REWRITERS, judged_payload, context, earlier) ?? rows
}

const rule_rewrite = {
	NOTE_SEPARATOR,
	after_verdict,
	rewrite,
}

export type { RuleRewrite }
export { rule_rewrite }
