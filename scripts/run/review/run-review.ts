// The pure decisions `josh run:review` makes, kept apart from the side effects the same way
// `run-merge.ts` is kept apart from `run-merge-steps.ts`.
//
// `run:review` starts the gate and, once it is green, writes the `/code-review` brief in one call
// (joshuafolkken/kit#5938), so round 1 reads the tree the gate passed. Two facts have to be decided
// from what the stamps say, and both are decided here so a test can pin them without a gate ever
// running:
//
// - **whether the review verdict may be adopted** — only over a green gate. Started together, the two
//   no longer guarantee that by their order, so it has to be a decision (`adopt_verdict`).
// - **how far the gate and the review overlapped** — the measurement the parallel start exists to
//   produce, computed from the four timestamps `run-review-steps.ts` records.

import { MS_PER_SECOND } from '#scripts/lib/timeouts'

const ADOPT = 'adopt'
const BLOCKED = 'blocked'

type AdoptVerdict = typeof ADOPT | typeof BLOCKED

// A red gate blocks the review verdict outright, whatever the review concluded: running the gate
// beside the review is only safe while a red gate can still stop the commit. `--join` exits non-zero
// on `blocked`, so the guard is the command's exit code rather than a sentence a child has to read
// and obey.
function adopt_verdict(is_gate_green: boolean): AdoptVerdict {
	return is_gate_green ? ADOPT : BLOCKED
}

const GATE_GREEN = 'green'
const GATE_RUNNING = 'running'
const GATE_RED = 'red'
const GATE_MOVED = 'moved'

type GateState = typeof GATE_GREEN | typeof GATE_RUNNING | typeof GATE_RED | typeof GATE_MOVED

// The four states the join waits on, decided from three readings the steps take of the stamps a real
// `josh gate` writes: a green stamp covering this tree, the in-flight marker's writer still alive, and
// a green stamp covering the tree this pair's gate started on.
// Green wins over running, because a gate that has already recorded green is done however the marker
// reads; a marker whose writer is gone with no green stamp is a gate that finished red or died, which
// is the safe direction — the join reports red and the verdict is blocked.
//
// **A gate that finished green on a tree that has since moved is not red** (joshuafolkken/kit#4774): a
// round-1 reviewer fixing in place moves the tree after the gate recorded green, so the stamp no longer
// covers it. That is `moved` — still not adoptable, but the gate never failed, and the gate that
// follows re-runs on the moved tree.
function gate_state(is_green: boolean, is_running: boolean, is_moved = false): GateState {
	if (is_green) return GATE_GREEN
	if (is_running) return GATE_RUNNING
	if (is_moved) return GATE_MOVED

	return GATE_RED
}

// The `--join` exit code of a `moved` gate, read by `josh ship` (`run-ship-review-steps.ts`).
const MOVED_EXIT_CODE = 2
// The `--join` exit code of an unpinned change the background `test:pinned` found
// (joshuafolkken/kit#4770). `josh ship` never drains it, whatever the reviewer fixed.
const UNPINNED_EXIT_CODE = 3
// The exit code of a wait cut at the chunk below the prompt-cache TTL with its work still running —
// `--join --chunk`'s gate and `run:chain`'s background opening (joshuafolkken/kit#8309, #8705).
const PENDING_EXIT_CODE = 4
// The exit code of a dispatched lane child's reopen after an attested round 1, which is the ship's
// round (joshuafolkken/kit#9339): `run:chain` reads it to point the next step at the ship.
const HANDOVER_EXIT_CODE = 5
// `josh ship` opens the interaction brief itself, so its `run:review` opens code's alone.
const CODE_ONLY_FLAG = '--code-only'

function is_gate_settled(state: GateState): boolean {
	return state !== GATE_RUNNING
}

const SECONDS_DECIMALS = 1
const NO_OVERLAP = 0

interface TimingStart {
	gate_started_at: string
	review_started_at: string
}

interface ReviewTiming extends TimingStart {
	gate_ended_at: string
	review_ended_at: string
}

function format_seconds(seconds: number): string {
	return `${seconds.toFixed(SECONDS_DECIMALS)}s`
}

// Clamped at zero, because a span is a duration and cannot run backwards. The one way `to` precedes
// `from` is a green gate stamp left by an earlier run on an identical tree, whose `taken_at` predates
// this run's start — a display artifact that never touches the adopt/block decision, which keys off the
// gate state and not this timestamp.
function span_seconds(from: string, to: string): number {
	return Math.max(NO_OVERLAP, (Date.parse(to) - Date.parse(from)) / MS_PER_SECOND)
}

// The wall-clock the gate and the review were both running: from the later of the two starts to the
// earlier of the two ends. Clamped at zero so two windows that never met read as no overlap rather
// than as a negative span, which is the answer for a serial run and the one this command exists to
// move off zero.
function overlap_seconds(timing: ReviewTiming): number {
	const start = Math.max(Date.parse(timing.gate_started_at), Date.parse(timing.review_started_at))
	const end = Math.min(Date.parse(timing.gate_ended_at), Date.parse(timing.review_ended_at))

	return Math.max(NO_OVERLAP, (end - start) / MS_PER_SECOND)
}

// The three lines a `--join` prints so a reader — `chain-rule.md`'s overlap check — can
// see the gate ran inside the review rather than in front of it.
function format_timing(timing: ReviewTiming): string {
	const gate = span_seconds(timing.gate_started_at, timing.gate_ended_at)
	const review = span_seconds(timing.review_started_at, timing.review_ended_at)

	return [
		`gate:    ${timing.gate_started_at} → ${timing.gate_ended_at} (${format_seconds(gate)})`,
		`review:  ${timing.review_started_at} → ${timing.review_ended_at} (${format_seconds(review)})`,
		`overlap: ${format_seconds(overlap_seconds(timing))}`,
	].join('\n')
}

const run_review = {
	ADOPT,
	BLOCKED,
	CODE_ONLY_FLAG,
	GATE_GREEN,
	GATE_MOVED,
	GATE_RED,
	GATE_RUNNING,
	HANDOVER_EXIT_CODE,
	MOVED_EXIT_CODE,
	PENDING_EXIT_CODE,
	UNPINNED_EXIT_CODE,
	adopt_verdict,
	format_timing,
	gate_state,
	is_gate_settled,
	overlap_seconds,
}

export type { AdoptVerdict, GateState, ReviewTiming, TimingStart }
// The state constants are exported by name as well as on the namespace: read back off the namespace
// object their literal types widen to `string`, so a test passing `run_review.GATE_RED` to a
// `GateState` parameter would not type-check — the same reason `run-liveness.ts` exports its verdicts
// by name.
export { GATE_GREEN, GATE_MOVED, GATE_RED, GATE_RUNNING, run_review }
