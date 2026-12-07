import type { Hash } from 'node:crypto'
import { run_board_render } from '#scripts/run/board/render/run-board-render'
import { run_board_render_stress_fixture } from '#scripts/run/board/render/run-board-render-stress-fixture'
import { run_board_cells, type Cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import type { TerminalSize } from '#scripts/run/board/run-board-fit'
import { run_board_theme, type Theme } from '#scripts/run/board/theme/run-board-theme'
import { board_bench_stats, type Stages } from './board-bench-stats'

// `josh board:bench`'s second's redraw on the board's thread (`tick`): the stress board rendered for the
// pane, each line restyled in the theme's look and the text painted as the frames' base. An idle tick
// renders the board it drew last; a changed one a board whose spinner turned.

const { timed, cpu_ms, kept } = board_bench_stats
const { board, notes } = run_board_render_stress_fixture
const SPINNERS = ['⠋', '⠙']

// One tick of the board with `spinner` on a pane of `size`, its lines and the painted base into `hash`.
function tick(stages: Stages, hash: Hash, size: TerminalSize, look: TickLook): Cells {
	const start = cpu_ms()
	const header = { ...board(), spinner: look.spinner }
	const lines = timed(stages, 'render', () =>
		run_board_render.render({ header, notes: notes(), size }),
	)
	const text = timed(stages, 'restyle', () =>
		lines.map((line) => run_board_theme.restyle(look.theme, line)).join('\n'),
	)
	const base = run_board_cells.cells_of(size)

	timed(stages, 'paint', () => {
		run_board_cells_ansi.paint(base, text)
	})
	kept(stages, 'total', cpu_ms() - start)
	hash.update(text)

	return base
}

interface TickLook {
	theme: Theme | undefined
	spinner: string
}

function spinner_at(index: number): string {
	return SPINNERS[index % SPINNERS.length] ?? ''
}

// `count` ticks of the board in `theme`'s look: idle ones, the board unchanged, then changed ones.
function ticks(
	hash: Hash,
	size: TerminalSize,
	theme: Theme | undefined,
	count: number,
): { idle: Stages; changed: Stages } {
	const idle: Stages = new Map()
	const changed: Stages = new Map()

	tick(new Map(), hash, size, { theme, spinner: spinner_at(0) })

	for (let index = 0; index < count; index += 1) {
		tick(idle, hash, size, { theme, spinner: spinner_at(0) })
	}

	for (let index = 1; index <= count; index += 1) {
		tick(changed, hash, size, { theme, spinner: spinner_at(index) })
	}

	return { idle, changed }
}

const board_bench_tick = { ticks }

export { board_bench_tick }
