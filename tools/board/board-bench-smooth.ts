import { performance } from 'node:perf_hooks'
import { run_board_motion_fixture, type Scene } from '#scripts/run/board/run-board-motion-fixture'
import type { DrawKind, DrawTimer } from '#scripts/run/board/run-board-state'
import { run_board_theme_registry } from '#scripts/run/board/theme/run-board-theme-registry'
import type { ThemeValue } from '#scripts/run/board/theme/run-board-theme-run'
import type { StressBoard } from '#scripts/run/board/theme/run-board-theme-stress-fixture'
import { board_bench_stats } from './board-bench-stats'

// `josh board:bench --smooth`: every frame the real frame loop draws in a theme's scene, smoothness on or
// off, timed. The scene is replayed as `board:smooth-check` replays it (`run_board_motion_fixture.
// spun_writes`, a virtual clock, a terminal taking no time); each frame — the layers composed, what runs
// before the write, the change found, encoded and handed to the write — is timed in wall and thread CPU
// time where `--timing` times it (`run_board_timing_frames.drawn`, kind `turn`).

const { START_MS, spun_writes } = run_board_motion_fixture
const { cpu_ms } = board_bench_stats
const ENCODER = new TextEncoder()

// One theme × scene on one board, smoothness on or off, for whole seconds.
interface SmoothPair {
	value: ThemeValue
	scene: Scene
	board: StressBoard
	is_smooth: boolean
	seconds: number
}

// One frame the loop drew: when on the scene's clock, its wall time and its thread CPU time, in ms.
interface Frame {
	at_ms: number
	ms: number
	cpu_ms: number
}

// What a pair measured: every frame, the writes made and their bytes, and the thread CPU the whole
// replay took — frames, wakes and the fixture's own bookkeeping.
interface Measured {
	frames: Array<Frame>
	writes: number
	bytes: number
	loop_cpu_ms: number
}

// The frame loop's draws timed into `frames`; every other kind of draw run untimed.
function timer_into(frames: Array<Frame>): (now: () => number) => DrawTimer {
	return function timer(now: () => number): DrawTimer {
		return function time_draw<T>(kind: DrawKind, draw: () => T): T {
			if (kind !== 'turn') return draw()
			const at_ms = now() - START_MS
			const cpu_start = cpu_ms()
			const start = performance.now()
			const result = draw()

			frames.push({ at_ms, ms: performance.now() - start, cpu_ms: cpu_ms() - cpu_start })

			return result
		}
	}
}

// `pair` replayed with every frame timed.
async function measured(pair: SmoothPair): Promise<Measured> {
	const frames: Array<Frame> = []
	const cpu_start = cpu_ms()
	const spun = await spun_writes({
		...pair,
		write_ms: 0,
		timer: timer_into(frames),
		registry: run_board_theme_registry.factory_of,
	})
	const loop_cpu_ms = cpu_ms() - cpu_start
	const bytes = spun.writes.reduce((sum, { raw }) => sum + ENCODER.encode(raw).length, 0)

	return { frames, writes: spun.writes.length, bytes, loop_cpu_ms }
}

const board_bench_smooth = { measured }

export { board_bench_smooth }
export type { Frame, Measured, SmoothPair }
