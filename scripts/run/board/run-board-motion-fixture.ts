import { run_board_cells, type Cells } from './run-board-cells'
import { run_board_cells_ansi } from './run-board-cells-ansi'
import type { TerminalSize } from './run-board-fit'
import { run_board_frame_fixture } from './run-board-frame-fixture'
import type { FrameScreen } from './run-board-frame-loop'
import type { MotionFrame, MotionRun } from './run-board-motion-check-fixture'
import type { SpinPorts, Turning } from './run-board-spin-turn'
import type { DrawTimer } from './run-board-state'
import { run_board_type_rows } from './run-board-type-rows'
import type { DemoKey } from './theme/host/run-board-theme-host-sample'
import { run_board_theme_events } from './theme/run-board-theme-events'
import { run_board_theme_layout } from './theme/run-board-theme-layout'
import { run_board_theme_roles } from './theme/run-board-theme-roles'
import {
	run_board_theme_run,
	type ThemeRegistry,
	type ThemeRun,
	type ThemeValue,
} from './theme/run-board-theme-run'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from './theme/run-board-theme-stress-fixture'

// joshuafolkken/kit#8936: a theme's scene replayed through the real frame loop on a stress board, each
// frame as the terminal took it — its writes, when, and how many cells they changed — for the motion
// check (`run-board-motion-check-fixture.ts`).

type Scene = 'opening' | 'ending' | 'idle' | DemoKey

// The opening, the ending, the idle board and the demo's events.
const SCENES: ReadonlyArray<Scene> = ['opening', 'ending', 'idle', 'a', 'i', 'n', 'p', 'r']
const START_MS = 1_000_000
const SECONDS = 2

// What is replayed: a theme (none: ''), on a board, in a scene, on a terminal taking `write_ms` a write.
// `registry` gives the theme's factory: kit's registry for kit's themes, an add-on's own for an add-on —
// the caller's choice, so the replay holds no theme of its own.
interface Replay {
	value: ThemeValue
	board: StressBoard
	scene: Scene
	write_ms: number
	registry: ThemeRegistry
}

// A replay spun for whole seconds, smoothness on or off; `timer`, handed the fixture's clock, times the
// frame loop's draws as `--timing` does (`josh board:bench --smooth`).
interface Spin extends Replay {
	seconds: number
	is_smooth: boolean
	timer?: ((now: () => number) => DrawTimer) | undefined
}

// What a spin wrote over its base, the board the terminal starts from: every write and when (on the
// fixture's clock, from `START_MS`), and the index of the write each sleep ends a frame at.
interface Spun {
	base: Cells
	writes: ReturnType<typeof run_board_frame_fixture.spin_ports>['writes']
	marks: Array<number>
}

const { cells_of, copy } = run_board_cells
const { end_part, play_part, run_of, tick_at } = run_board_theme_run

function copy_of(cells: Cells): Cells {
	const to = cells_of({ rows: cells.rows, columns: cells.columns })

	copy(cells, to)

	return to
}

// The theme run in `scene`, its factory from `registry`: its opening as a fresh run starts it, its ending,
// or idle with the demo's event `scene` playing.
function run_in(
	scene: Scene,
	value: ThemeValue,
	row_text: string,
	registry: ThemeRegistry,
): ThemeRun {
	const run = run_of(value, registry)

	if (scene === 'opening') return run
	if (scene === 'ending') play_part(run, 'ending', START_MS)
	else end_part(run)
	if (scene === 'ending' || scene === 'idle') return run
	run.demo = {
		timeline: run_board_theme_events.demo_timeline(scene, row_text, tick_at(run, START_MS)),
		entered: value,
	}

	return run
}

// The ports `spin_to_second` writes to, with the index of the write each sleep ends a frame at.
function recorded(
	write_ms: number,
): ReturnType<typeof run_board_frame_fixture.spin_ports> & { marks: Array<number> } {
	const spun = run_board_frame_fixture.spin_ports(START_MS, write_ms)
	const marks: Array<number> = []
	const { sleep } = spun.ports

	spun.ports.sleep = async (ms: number) => {
		marks.push(spun.writes.length)
		await sleep(ms)
	}

	return { ...spun, marks }
}

// How many cells differ between `before` and `after`, counted in place: a frame diff runs on every
// cell of every frame, so it allocates nothing per cell.
function differing(before: Cells, after: Cells): number {
	let count = 0

	for (let index = 0; index < after.chars.length; index += 1) {
		if (
			after.chars[index] !== before.chars[index] ||
			after.styles[index] !== before.styles[index]
		) {
			count += 1
		}
	}

	return count
}

// How many cells painting `writes` onto `terminal` changes.
function changed_by(terminal: Cells, writes: ReadonlyArray<string>): number {
	const before = copy_of(terminal)

	for (const write of writes) run_board_cells_ansi.paint(terminal, write)

	return differing(before, terminal)
}

// The writes split into groups at the marks, one a frame.
function groups_of(spun: Spun): Array<Spun['writes']> {
	const ends = [...spun.marks, spun.writes.length]

	return ends.map((end, index) => spun.writes.slice(ends[index - 1] ?? 0, end))
}

// The writes split into frames at the marks, each with when it was made and the cells it changed.
function frames_of(spun: Spun): Array<MotionFrame> {
	const terminal = copy_of(spun.base)

	return groups_of(spun).map((group) => {
		const writes = group.map(({ raw }) => raw)

		return { at_ms: group[0]?.at_ms ?? 0, writes, changed: changed_by(terminal, writes) }
	})
}

// When each frame that wrote anything was made — the due times, which need no cells painted.
function written_at(spun: Spun): Array<number> {
	return groups_of(spun).flatMap((group) => group.slice(0, 1).map(({ at_ms }) => at_ms))
}

function ports_of(
	spun: ReturnType<typeof recorded>,
	spin: Spin,
	run: ThemeRun,
	size: TerminalSize,
): SpinPorts {
	return {
		...spun.ports,
		size: () => size,
		theme: spin.value === '' ? undefined : spin.value,
		theme_run: run,
		time_draw: spin.timer?.(spun.ports.now),
	}
}

// One second spun after another, `left` of them, a frame begun at each.
async function spin_seconds(
	turning: Turning,
	spun: ReturnType<typeof recorded>,
	screen: FrameScreen,
	left: number,
): Promise<void> {
	if (left === 0) return
	spun.marks.push(spun.writes.length)
	await run_board_frame_fixture.spin_to_second(turning, spun.ports, screen)
	await spin_seconds(turning, spun, screen, left - 1)
}

// `spin` from `START_MS`: the stress board laid out, the theme run in its scene with smoothness set,
// through the real frame loop on the virtual clock, a frame begun at each second.
async function spun_writes(spin: Spin): Promise<Spun> {
	const { cells, view, size } = run_board_theme_stress_fixture.stress_board(spin.board)
	const layout = run_board_theme_layout.layout_of(view, run_board_theme_roles.grid_of(cells), size)
	const run = run_in(spin.scene, spin.value, layout?.row_text ?? '', spin.registry)
	const spun = recorded(spin.write_ms)
	const turning: Turning = { ...view, typing: run_board_type_rows.NO_TYPING }
	const screen: FrameScreen = { base: '', base_cells: cells, front: copy_of(cells) }

	run.is_smooth = spin.is_smooth
	spun.ports = ports_of(spun, spin, run, size)
	await spin_seconds(turning, spun, screen, spin.seconds)

	return { base: cells, writes: spun.writes, marks: spun.marks }
}

// What `SECONDS` seconds of `replay` write, smoothness on as a fresh run starts it.
async function replay_spun(replay: Replay): Promise<Spun> {
	return await spun_writes({ ...replay, seconds: SECONDS, is_smooth: true })
}

function label_of(replay: Omit<Replay, 'write_ms'>): string {
	const { columns, rows } = replay.board
	const theme = replay.value === '' ? 'none' : replay.value

	return `${theme} ${String(columns)}x${String(rows)} ${replay.scene}`
}

// `replay` on a terminal taking `write_ms` a write, labelled, with when each frame was due: when the same
// replay made it on a terminal taking no time.
async function motion_run(replay: Omit<Replay, 'write_ms'>, write_ms: number): Promise<MotionRun> {
	const due = await replay_spun({ ...replay, write_ms: 0 })
	const frames = frames_of(await replay_spun({ ...replay, write_ms }))

	return { label: label_of(replay), frames, due_ms: written_at(due) }
}

const run_board_motion_fixture = { SCENES, START_MS, copy_of, motion_run, run_in, spun_writes }

export { run_board_motion_fixture }
export type { Scene, Spin, Spun }
