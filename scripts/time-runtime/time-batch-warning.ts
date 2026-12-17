import type { WarnRecord } from '#scripts/josh/hook-decision'
import { time_batch_guard, type GuardedCall } from './time-batch-guard'
import { time_bundles } from './time-bundles'
import { time_spans, type Span } from './time-spans'

// The batching guard's pre-refusal warning: the run cannot see how many single-call turns it has
// issued in a row, so the turn before the refusal names that count. The count is read in the frame
// `time-batch-guard.ts` refuses in — its sequence start and its turns since the last refusal — so the
// warning and the refusal never disagree about which turn is the last one allowed.

interface StreakCount {
	// Closed single-call turns that count toward the refusal.
	closed: number
	// The closed count at which the next call is refused.
	limit: number
}

// A refusal before the open sequence makes the sequence's own length the count; inside it, the turns
// since that refusal, against the re-fire cadence — the two branches `is_sequence_at_limit` takes.
function streak_count(sequence: ReadonlyArray<Span>, refused_at_ms: number): StreakCount {
	if (refused_at_ms < time_batch_guard.sequence_started_ms(sequence)) {
		return { closed: sequence.length, limit: time_batch_guard.SEQUENCE_BEFORE_LIMIT }
	}

	return {
		closed: time_batch_guard.turns_since(sequence, refused_at_ms),
		limit: time_batch_guard.REFIRE_EVERY,
	}
}

// Once per closed turn: the calls of one turn all read the same closed history, so only the first warns.
function is_warned_this_turn(sequence: ReadonlyArray<Span>, warned_at_ms: number): boolean {
	return warned_at_ms >= (sequence.at(-1)?.ended_ms ?? warned_at_ms)
}

// `n` counts the turn in hand; the refusal comes on the turn after it. The remedy is the refusal's own
// pointer, so the route is named once.
function warning_text({ closed, limit }: StreakCount): string {
	const turn = String(closed + 1)
	const refused_turn = String(limit + 1)

	return `💡 batching: single-call turn ${turn} of ${refused_turn}; the next single-call turn is refused. Pair the calls that do not need each other's result now. ${time_batch_guard.RULE_POINTER}`
}

function text(tail: string, call: GuardedCall, record: WarnRecord): string | undefined {
	if (!time_batch_guard.is_guarded_call(call)) return undefined

	const sequence = time_bundles.open_sequence(time_spans.parse_timeline(tail).spans)
	const count = streak_count(sequence, record.refused_at_ms)

	if (count.closed !== count.limit - 1 || is_warned_this_turn(sequence, record.warned_at_ms)) {
		return undefined
	}

	return warning_text(count)
}

// Apart from the refusal's and the notice's records, so a warning never moves either.
const STAMP_PREFIX = 'josh-batch-guard-warn-'

const time_batch_warning = { STAMP_PREFIX, text }

export { time_batch_warning }
