import { MS_PER_SECOND } from '#scripts/lib/timeouts'
import { run_board_frame_pace } from '#scripts/run/board/run-board-frame-pace'
import type { Frame, Measured } from './board-bench-smooth'
import type { Cold } from './board-bench-smooth-cli'
import { board_bench_stats } from './board-bench-stats'

// `josh board:bench --smooth`'s figures for one pair: frames, writes and bytes, the frame time's median,
// 95th and 99th percentile and most, the frames over the frame ceiling's budget and over a 120 Hz
// display's refresh, and the thread CPU a second of animation took — the frames' and the whole
// replay's — with every frame over the budget kept with its moment.

const { median, longest, percentile } = board_bench_stats
// The frame budget at the ceiling in force, and the refresh of the user's displays.
const BUDGET_MS = run_board_frame_pace.MIN_FRAME_MS
const DISPLAY_HZ = 120
const REFRESH_MS = MS_PER_SECOND / DISPLAY_HZ
const P95 = 95
const P99 = 99
const DIGITS = 2
const PERCENT = 100
const KILO = 1000
const LABEL_WIDTH = 26

// One pair's figures.
interface Figures {
	frames: number
	writes: number
	bytes: number
	median_ms: number
	p95_ms: number
	p99_ms: number
	max_ms: number
	over_budget: number
	over_refresh: number
	frame_cpu_per_s: number
	loop_cpu_per_s: number
	slow: Array<Frame>
}

// A pair named, with its figures.
interface PairResult extends Figures {
	theme: string
	scene: string
	board: string
	mode: 'on' | 'off'
}

function figures_of(measured: Measured, seconds: number): Figures {
	const times = measured.frames.map(({ ms }) => ms)
	const frame_cpu = measured.frames.reduce((sum, frame) => sum + frame.cpu_ms, 0)

	return {
		frames: times.length,
		writes: measured.writes,
		bytes: measured.bytes,
		median_ms: median(times),
		p95_ms: percentile(times, P95),
		p99_ms: percentile(times, P99),
		max_ms: longest(times),
		over_budget: times.filter((ms) => ms > BUDGET_MS).length,
		over_refresh: times.filter((ms) => ms > REFRESH_MS).length,
		frame_cpu_per_s: frame_cpu / seconds,
		loop_cpu_per_s: measured.loop_cpu_ms / seconds,
		slow: measured.frames.filter(({ ms }) => ms > BUDGET_MS),
	}
}

function share(count: number, of: number): string {
	return `${String(count)} (${((count / Math.max(1, of)) * PERCENT).toFixed(DIGITS)}%)`
}

function line_of(result: PairResult): string {
	const label = `${result.theme} ${result.board} ${result.scene} ${result.mode}`
	const times = [result.median_ms, result.p95_ms, result.p99_ms, result.max_ms]
		.map((ms) => ms.toFixed(DIGITS))
		.join('/')

	return [
		label.padEnd(LABEL_WIDTH),
		`frames ${String(result.frames)} writes ${String(result.writes)}`,
		`kB ${(result.bytes / KILO).toFixed(0)}`,
		`ms med/p95/p99/max ${times}`,
		`>8.0 ${share(result.over_budget, result.frames)}`,
		`>8.33 ${share(result.over_refresh, result.frames)}`,
		`cpu ms/s ${result.frame_cpu_per_s.toFixed(0)}/${result.loop_cpu_per_s.toFixed(0)}`,
	].join('  ')
}

function cold_line(cold: Cold): string {
	const theme = cold.value === '' ? 'none' : cold.value

	return `cold ${theme} ${cold.board}  first ${cold.first_ms.toFixed(DIGITS)} ms  next ${cold.second_ms.toFixed(DIGITS)} ms`
}

const board_bench_smooth_lines = { BUDGET_MS, REFRESH_MS, cold_line, figures_of, line_of }

export { board_bench_smooth_lines }
export type { Figures, PairResult }
