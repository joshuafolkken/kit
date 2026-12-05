import { lane_stats } from '#scripts/lane/lane-stats'
import type { DrawKind, DrawTimer } from './run-board-state'

// `run:board --timing`'s CPU time of a live board's two draws — a second's redraw (`tick`) and a frame
// between (`turn`) — beside their wall time (`run-board-timing.ts`): each draw's own thread CPU time,
// the sections timed inside it included. A draw whose wall time is far above its CPU time waited on a
// loaded machine; one near it is the board's own work, so the report answers "machine or code" by itself.

type Row = [string, string]

const KINDS: ReadonlyArray<DrawKind> = ['tick', 'turn']
// The draws kept, by kind; the latest only on a board timed for hours.
const KEEP = 100_000
// The most kept at once: the latest `KEEP` and as many before them, dropped together.
const HELD = KEEP + KEEP

interface CpuDraws {
	timer: DrawTimer
	rows: () => Array<Row>
}

function longest(samples: ReadonlyArray<number>): number {
	let max = 0

	for (const ms of samples) max = Math.max(max, ms)

	return max
}

function row_of(kind: DrawKind, samples: ReadonlyArray<number>): Array<Row> {
	const median = lane_stats.median(samples)

	if (median === undefined) return []
	const counted = `(n ${String(samples.length)})`

	return [
		[`${kind} cpu`, `max ${longest(samples).toFixed(1)} · median ${median.toFixed(1)} ${counted}`],
	]
}

// `ms` kept with the latest `KEEP` to `HELD` before it: the oldest `KEEP` dropped at once, so a draw
// moves no samples but every `KEEP`th.
function kept(samples: Array<number>, ms: number): void {
	samples.push(ms)
	if (samples.length >= HELD) samples.splice(0, KEEP)
}

// `time` with each tick and turn's CPU time taken too, read by `cpu_ms`; `time` as it is without it.
function cpu_timed(time: DrawTimer, cpu_ms: (() => number) | undefined): CpuDraws {
	if (cpu_ms === undefined) return { timer: time, rows: () => [] }
	const read = cpu_ms
	const samples = new Map<DrawKind, Array<number>>(KINDS.map((kind) => [kind, []]))

	function timer<T>(kind: DrawKind, draw: () => T): T {
		const into = samples.get(kind)
		const start = into === undefined ? 0 : read()

		try {
			return time(kind, draw)
		} finally {
			if (into !== undefined) kept(into, read() - start)
		}
	}

	return { timer, rows: () => KINDS.flatMap((kind) => row_of(kind, samples.get(kind) ?? [])) }
}

const run_board_timing_cpu = { HELD, KEEP, cpu_timed }

export { run_board_timing_cpu }
