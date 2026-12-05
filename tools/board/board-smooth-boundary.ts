import type { Cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { run_board_frame_fixture } from '#scripts/run/board/run-board-frame-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/run-board-theme-host-state'
import { board_smooth_replay, type Replayed, type Write } from './board-smooth-replay'

// `josh board:smooth-check`'s boundaries: the two replays' writes painted, each onto an emulated
// terminal started from the base, and the screens compared at every tick boundary. A blank start
// would leave never-written cells and show false differences.

const { TICK_MS } = run_board_theme_host_state
const MS_PER_SECOND = 1000

// A cell (1-based) and what it holds with smoothness on and off.
interface CellDiff {
	row: number
	column: number
	on: { char: string; sgr: string }
	off: { char: string; sgr: string }
}

// A boundary whose screens differ, and the cells that do.
interface BoundaryDiff {
	at_ms: number
	cells: Array<CellDiff>
}

// An emulated terminal and the writes it has yet to take.
interface Walk {
	terminal: Cells
	writes: ReadonlyArray<Write>
	next: number
}

function walk_of(replayed: Replayed): Walk {
	return { terminal: board_smooth_replay.copy_of(replayed.base), writes: replayed.writes, next: 0 }
}

// Every write made by `at_ms` painted onto the walk's terminal.
function advance(walk: Walk, at_ms: number): void {
	const end = walk.writes.findIndex((write, index) => index >= walk.next && write.at_ms > at_ms)
	const until = end === -1 ? walk.writes.length : end

	for (const write of walk.writes.slice(walk.next, until)) {
		run_board_cells_ansi.paint(walk.terminal, write.raw)
	}

	walk.next = until
}

function is_same(on: Cells, off: Cells, index: number): boolean {
	return on.chars[index] === off.chars[index] && on.styles[index] === off.styles[index]
}

function cell_diff(on: Cells, off: Cells, index: number): CellDiff {
	const row = Math.floor(index / on.columns) + 1
	const column = (index % on.columns) + 1
	const { cell_at } = run_board_frame_fixture

	return { row, column, on: cell_at(on, row, column), off: cell_at(off, row, column) }
}

// The cells where `on` and `off` differ.
function differing(on: Cells, off: Cells): Array<CellDiff> {
	const indices = [...on.chars.keys()].filter((index) => !is_same(on, off, index))

	return indices.map((index) => cell_diff(on, off, index))
}

// Whether any cell of `on` differs from `off`.
function is_differing(on: Cells, off: Cells): boolean {
	return on.chars.some((_char, index) => !is_same(on, off, index))
}

// The boundary at `at_ms` where both walks' screens differ, every write made by then painted; its cells
// only where `is_cells` asks — a run that differs at most boundaries would hold every cell of each.
function boundary_at(
	walks: { on: Walk; off: Walk },
	at_ms: number,
	is_cells: boolean,
): BoundaryDiff | undefined {
	advance(walks.on, at_ms)
	advance(walks.off, at_ms)
	const [on, off] = [walks.on.terminal, walks.off.terminal]

	if (!is_differing(on, off)) return undefined

	return { at_ms, cells: is_cells ? differing(on, off) : [] }
}

// The boundaries in `seconds` where the screen with smoothness on differs from the one with it off, with
// their cells where `is_cells` asks.
function boundaries(
	on: Replayed,
	off: Replayed,
	seconds: number,
	is_cells = false,
): Array<BoundaryDiff> {
	const walks = { on: walk_of(on), off: walk_of(off) }
	const found: Array<BoundaryDiff> = []

	for (let at_ms = 0; at_ms < seconds * MS_PER_SECOND; at_ms += TICK_MS) {
		const boundary = boundary_at(walks, at_ms, is_cells)

		if (boundary !== undefined) found.push(boundary)
	}

	return found
}

const board_smooth_boundary = { boundaries }

export { board_smooth_boundary }
export type { BoundaryDiff, CellDiff }
