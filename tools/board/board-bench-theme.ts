import type { Hash } from 'node:crypto'
import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { run_board_cells_diff } from '#scripts/run/board/run-board-cells-diff'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import { run_board_motion_fixture, type Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_screen } from '#scripts/run/board/run-board-screen'
import { run_board_theme, type Theme } from '#scripts/run/board/theme/run-board-theme'
import { run_board_theme_layer } from '#scripts/run/board/theme/run-board-theme-layer'
import { run_board_theme_layout } from '#scripts/run/board/theme/run-board-theme-layout'
import { run_board_theme_registry } from '#scripts/run/board/theme/run-board-theme-registry'
import { run_board_theme_roles } from '#scripts/run/board/theme/run-board-theme-roles'
import {
	run_board_theme_stress_fixture,
	type StressBoard,
} from '#scripts/run/board/theme/run-board-theme-stress-fixture'
import { board_bench_stats, type Stages } from './board-bench-stats'

// `josh board:bench`'s theme frames on one stress board: a theme's switch frame — its look's restyle and
// paint of the base, the layer built and drawn, and the whole screen written over a cleared one — and
// its turns, one a theme tick through each scene, each as the frame loop composes it: the base copied,
// the theme drawn over it, the cells that changed found and encoded. Every frame's bytes go into `hash`.

const { cells_of, copy } = run_board_cells
const { SCENES, START_MS, run_in } = run_board_motion_fixture
const { factory_of } = run_board_theme_registry
const { timed, cpu_ms, kept } = board_bench_stats
const TICK_MS = 50
const ENCODER = new TextEncoder()

interface Bench {
	board: StressBoard
	frames: number
	hash: Hash
}

// One theme's turns: their stages, and the frame of the heaviest.
interface ThemeBench {
	turn: Stages
	heaviest: { ms: number; scene: Scene; frame: number }
}

// The changed cells of `canvas` over `front` written as the frame loop writes them; their bytes.
function written(stages: Stages, bench: Bench, canvas: Cells, front: Cells): number {
	const text = timed(stages, 'diff', () => run_board_cells_diff.diff(canvas, front))
	const bytes = timed(stages, 'encode', () => ENCODER.encode(run_board_screen.synced(text)).length)

	bench.hash.update(text)
	kept(stages, 'bytes', bytes)

	return bytes
}

// One turn of `layer` at `at_ms`: the base copied, the theme drawn, the change written over `front`.
function turn(stages: Stages, bench: Bench, layer: Turned, at_ms: number): Cells {
	const start = cpu_ms()
	const canvas = timed(stages, 'base', () => {
		const fresh = cells_of(layer.base)

		copy(layer.base, fresh)

		return fresh
	})

	timed(stages, 'theme', () => {
		layer.layer.draw(canvas, at_ms)
	})
	written(stages, bench, canvas, layer.front)
	kept(stages, 'total', cpu_ms() - start)

	return canvas
}

interface Turned {
	layer: ReturnType<typeof run_board_theme_layer.theme_layer>
	base: Cells
	front: Cells
}

function noted(found: ThemeBench, stages: Stages, scene: Scene, frame: number): void {
	const totals = stages.get('total') ?? []
	const ms = totals.at(-1) ?? 0

	if (ms > found.heaviest.ms) found.heaviest = { ms, scene, frame }
}

// `scene` played for `bench.frames` theme ticks; its first frame, which builds the theme, is a switch's
// and is drawn untimed.
function scene_turns(found: ThemeBench, bench: Bench, theme: Theme, scene: Scene): void {
	const { cells, view } = run_board_theme_stress_fixture.stress_board(bench.board)
	const layout = run_board_theme_layout.layout_of(view, run_board_theme_roles.grid_of(cells), cells)
	const run = run_in(scene, theme, layout?.row_text ?? '', factory_of)
	const turned: Turned = {
		layer: run_board_theme_layer.theme_layer(run, view),
		base: cells,
		front: cells,
	}

	turned.front = turn(new Map(), bench, turned, START_MS)

	for (let frame = 1; frame < bench.frames; frame += 1) {
		turned.front = turn(found.turn, bench, turned, START_MS + frame * TICK_MS)
		noted(found, found.turn, scene, frame)
	}
}

// The base `text` restyled in `theme`'s look and painted, as a switch's redraw does.
function base_in(stages: Stages, theme: Theme, text: string, size: TerminalSize): Cells {
	const looked = timed(stages, 'restyle', () => run_board_theme.restyle(theme, text))
	const base = cells_of(size)

	timed(stages, 'paint', () => {
		run_board_cells_ansi.paint(base, looked)
	})

	return base
}

// The frame a switch to `theme` writes: the base restyled in its look and painted, the theme built and
// drawn over it, and the whole screen written.
function switched(stages: Stages, bench: Bench, theme: Theme): void {
	const { view, text, size } = run_board_theme_stress_fixture.stress_board(bench.board)
	const start = cpu_ms()
	const canvas = cells_of(size)
	const layer = run_board_theme_layer.theme_layer(run_in('idle', theme, '', factory_of), view)

	copy(base_in(stages, theme, text, size), canvas)
	timed(stages, 'theme', () => {
		layer.draw(canvas, START_MS)
	})
	written(stages, bench, canvas, cells_of(size))
	kept(stages, 'total', cpu_ms() - start)
}

// `theme`'s turns on `bench`'s board through every scene.
function theme_bench(bench: Bench, theme: Theme): ThemeBench {
	const found: ThemeBench = { turn: new Map(), heaviest: { ms: 0, scene: 'idle', frame: 0 } }

	for (const scene of SCENES) scene_turns(found, bench, theme, scene)

	return found
}

const board_bench_theme = { switched, theme_bench }

export { board_bench_theme }
export type { Bench, ThemeBench }
