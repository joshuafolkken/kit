import {
	metrics_durations,
	TRAILING_GATES,
	type DurationChange,
	type GateSample,
} from './metrics-durations'

// Whether the counted gates prove a gate or unit regression. The median of few, old gates is another
// change's duration, so a slowdown fails only when a majority of the five are recent and each over the
// baseline, and one of those ran in this lane (joshuafolkken/kit#9243). A startup is timed at the
// check, so it needs no such proof.

// A counted gate older than a day measured another change.
const FRESH_MS = 86_400_000

// What a regression is proven from: the gates the median read, when it is read, and the lane it is
// read in — `undefined` outside one, where any lane's gates prove it.
interface DurationEvidence {
	samples: ReadonlyArray<GateSample>
	now_ms: number
	issue: number | undefined
}

function slow_samples(
	change: DurationChange,
	{ samples, now_ms }: DurationEvidence,
): ReadonlyArray<GateSample> {
	const name = metrics_durations.recorded_name(change)
	if (name === undefined) return []

	const oldest_ms = now_ms - FRESH_MS

	return samples.filter(
		(row) =>
			row.end_ms >= oldest_ms && metrics_durations.is_regression({ ...change, current: row[name] }),
	)
}

function is_proven(change: DurationChange, evidence: DurationEvidence): boolean {
	if (!metrics_durations.is_recorded(change)) return true

	const slow = slow_samples(change, evidence)
	const { issue } = evidence
	const is_own = issue === undefined || slow.some((row) => row.issue === issue)

	return slow.length >= TRAILING_GATES && is_own
}

const metrics_duration_evidence = { is_proven }

export type { DurationEvidence }
export { metrics_duration_evidence }
