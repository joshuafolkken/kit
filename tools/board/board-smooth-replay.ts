import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import { run_board_frame_fixture } from '#scripts/run/board/run-board-frame-fixture'
import type { FrameScreen } from '#scripts/run/board/run-board-frame-loop'
import { run_board_motion_fixture, type Scene } from '#scripts/run/board/run-board-motion-fixture'
import type { SpinPorts, Turning } from '#scripts/run/board/run-board-spin-turn'
import { run_board_theme_layout } from '#scripts/run/board/run-board-theme-layout'
import { run_board_theme_roles } from '#scripts/run/board/run-board-theme-roles'
import type { ThemeRun, ThemeValue } from '#scripts/run/board/run-board-theme-run'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from '#scripts/run/board/run-board-theme-stress-fixture'
import { run_board_type_rows } from '#scripts/run/board/run-board-type-rows'

// `josh board:smooth-check`'s replay: a theme in a scene on the live 200×50 stress board, through the
// real frame loop on a virtual clock (`run_board_frame_fixture.spin_to_second`) on a terminal taking no
// time, smoothness on or off; every write and when, counted from the scene's start.

const { START_MS, run_in } = run_board_motion_fixture
const { stress_board } = run_board_theme_stress_fixture
const LIVE = { columns: 200, rows: 50 }

// What is replayed: a theme (none: ''), in a scene, for whole seconds, smoothness on or off.
interface SmoothReplay {
	value: ThemeValue
	scene: Scene
	seconds: number
	is_smooth: boolean
}

// A write the board made: its bytes and when, in ms from the scene's start.
interface Write {
	at_ms: number
	raw: string
}

// What a replay wrote over its base: the board the terminal starts from.
interface Replayed {
	base: Cells
	writes: Array<Write>
}

function live_board(): StressBoard {
	const { MATRIX } = run_board_theme_stress_fixture
	const board = MATRIX.find(({ columns, rows }) => columns === LIVE.columns && rows === LIVE.rows)

	if (board === undefined) throw new Error('no live 200x50 stress board')

	return board
}

// A copy of `cells`: the terminal as the base leaves it.
function copy_of(cells: Cells): Cells {
	const to = run_board_cells.cells_of({ rows: cells.rows, columns: cells.columns })

	run_board_cells.copy(cells, to)

	return to
}

// The board's frame loop set up for a replay: its turning, ports and screen.
interface Spin {
	turning: Turning
	ports: SpinPorts
	screen: FrameScreen
}

// One second spun after another, `left` of them.
async function spin_seconds(spin: Spin, left: number): Promise<void> {
	if (left <= 0) return
	await run_board_frame_fixture.spin_to_second(spin.turning, spin.ports, spin.screen)
	await spin_seconds(spin, left - 1)
}

// The theme run of `smooth` on `board`, smoothness set.
function run_of(smooth: SmoothReplay, board: ReturnType<typeof stress_board>): ThemeRun {
	const { cells, view, size } = board
	const layout = run_board_theme_layout.layout_of(view, run_board_theme_roles.grid_of(cells), size)
	const run = run_in(smooth.scene, smooth.value, layout?.row_text ?? '')

	run.is_smooth = smooth.is_smooth

	return run
}

async function replay(smooth: SmoothReplay): Promise<Replayed> {
	const board = stress_board(live_board())
	const spun = run_board_frame_fixture.spin_ports(START_MS)
	const theme = smooth.value === '' ? undefined : smooth.value
	const spin: Spin = {
		turning: { ...board.view, typing: run_board_type_rows.NO_TYPING },
		ports: { ...spun.ports, size: () => board.size, theme, theme_run: run_of(smooth, board) },
		screen: { base: '', base_cells: board.cells, front: copy_of(board.cells) },
	}

	await spin_seconds(spin, smooth.seconds)

	return {
		base: board.cells,
		writes: spun.writes.map(({ at_ms, raw }) => ({ at_ms: at_ms - START_MS, raw })),
	}
}

const board_smooth_replay = { copy_of, replay }

export { board_smooth_replay }
export type { Replayed, SmoothReplay, Write }
