import { lane_stats } from '#scripts/lane/lane-stats'

// `josh board:bench`'s samples: each stage's CPU time per frame on the board's own thread, kept by frame
// kind and stage, and read back as median and max over the frames taken.

// One frame kind's stages, by name, each the CPU milliseconds of every frame taken.
type Stages = Map<string, Array<number>>

const MICROSECONDS_PER_MS = 1000
const WHOLE_PERCENT = 100

// The CPU time this thread has used so far, in milliseconds.
function cpu_ms(): number {
	const { user, system } = process.threadCpuUsage()

	return (user + system) / MICROSECONDS_PER_MS
}

function samples_of(stages: Stages, stage: string): Array<number> {
	const known = stages.get(stage)

	if (known !== undefined) return known
	const fresh: Array<number> = []

	stages.set(stage, fresh)

	return fresh
}

// `work` run, its CPU time kept as one sample of `stage`; what it returns.
function timed<T>(stages: Stages, stage: string, work: () => T): T {
	const start = cpu_ms()
	const result = work()

	samples_of(stages, stage).push(cpu_ms() - start)

	return result
}

// One sample of `stage` that is the sum of the frame's others, kept beside them.
function kept(stages: Stages, stage: string, ms: number): void {
	samples_of(stages, stage).push(ms)
}

function longest(samples: ReadonlyArray<number>): number {
	let max = 0

	for (const ms of samples) max = Math.max(max, ms)

	return max
}

// The median of `samples`; 0 where none was taken.
function median(samples: ReadonlyArray<number>): number {
	return lane_stats.median(samples) ?? 0
}

// The nearest-rank `percent` percentile of `samples`; 0 where none was taken.
function percentile(samples: ReadonlyArray<number>, percent: number): number {
	const sorted = samples.toSorted((left, right) => left - right)
	const rank = Math.ceil((percent / WHOLE_PERCENT) * sorted.length)

	return sorted[Math.max(0, rank - 1)] ?? 0
}

const board_bench_stats = { cpu_ms, kept, longest, median, percentile, samples_of, timed }

export { board_bench_stats }
export type { Stages }
