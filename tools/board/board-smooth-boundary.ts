import type { Cells } from '#scripts/run/board/run-board-cells'
import { run_board_cells_ansi } from '#scripts/run/board/run-board-cells-ansi'
import { run_board_frame_fixture } from '#scripts/run/board/run-board-frame-fixture'
import type { Scene } from '#scripts/run/board/run-board-motion-fixture'
import { run_board_theme_host_state } from '#scripts/run/board/theme/host/run-board-theme-host-state'
import {
	board_smooth_exceptions,
	type Kind,
	type KindMemo,
	type TailContext,
} from './board-smooth-exceptions'
import { board_smooth_replay, type Replayed, type Write } from './board-smooth-replay'

// `josh board:smooth-check`'s boundaries: the two replays' writes painted, each onto an emulated
// terminal started from the base, and the screens compared at every tick boundary. A blank start
// would leave never-written cells and show false differences.

const { TICK_MS } = run_board_theme_host_state
const MS_PER_SECOND = 1000

const { cell_kind, judged } = board_smooth_exceptions

// A cell (1-based), what it holds with smoothness on and off, and whether the difference is real or an
// accepted exception (`board-smooth-exceptions.ts`).
interface CellDiff {
	row: number
	column: number
	kind: Kind
	on: { char: string; sgr: string }
	off: { char: string; sgr: string }
}

// A boundary whose screens differ: how many cells of each kind, and the cells where asked.
interface BoundaryDiff {
	at_ms: number
	counts: Record<Kind, number>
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

function cell_diff(on: Cells, off: Cells, index: number, kind: Kind): CellDiff {
	const row = Math.floor(index / on.columns) + 1
	const column = (index % on.columns) + 1
	const { cell_at } = run_board_frame_fixture

	return { row, column, kind, on: cell_at(on, row, column), off: cell_at(off, row, column) }
}

// The cells (by index, ascending) where `on` and `off` differ.
function differing(on: Cells, off: Cells): Array<number> {
	return [...on.chars.keys()].filter((index) => !is_same(on, off, index))
}

// The shape the cell at `index` differs in: another glyph is real; else its styles' (`cell_kind`).
function index_kind(screens: { on: Cells; off: Cells }, index: number, memo: KindMemo): Kind {
	const { on, off } = screens

	if (on.chars[index] !== off.chars[index]) return 'real'

	return cell_kind({ on: on.styles[index] ?? 0, off: off.styles[index] ?? 0 }, memo)
}

function counts_of(kinds: ReadonlyArray<Kind>): Record<Kind, number> {
	const counts: Record<Kind, number> = { real: 0, wash: 0, row_tail: 0 }

	for (const kind of kinds) counts[kind] += 1

	return counts
}

// A comparison under way: both walks, the row tails' context, and whether the cells are kept.
interface Comparing {
	walks: { on: Walk; off: Walk }
	context: TailContext
	is_cells: boolean
}

// The boundary at `at_ms` where both screens differ, every write made by then painted, each differing
// cell judged real or an accepted exception; its cells only where `is_cells` asks — a run that differs
// at most boundaries would hold every cell of each.
function boundary_at(comparing: Comparing, at_ms: number): BoundaryDiff | undefined {
	const { walks, context } = comparing

	advance(walks.on, at_ms)
	advance(walks.off, at_ms)
	const screens = { on: walks.on.terminal, off: walks.off.terminal }
	const indices = differing(screens.on, screens.off)
	const memo: KindMemo = new Map()
	const kinds = judged(
		indices.map((index) => index_kind(screens, index, memo)),
		indices,
		context,
	)

	if (indices.length === 0) return undefined
	const cells = comparing.is_cells
		? indices.map((index, at) => cell_diff(screens.on, screens.off, index, kinds[at] ?? 'real'))
		: []

	return { at_ms, counts: counts_of(kinds), cells }
}

// The boundaries in `seconds` where the screen with smoothness on differs from the one with it off, in
// `look.scene`, with their cells where `look.is_cells` asks.
function boundaries(
	on: Replayed,
	off: Replayed,
	seconds: number,
	look: { scene: Scene; is_cells: boolean },
): Array<BoundaryDiff> {
	const context = { scene: look.scene, columns: on.base.columns, run: 0 }
	const comparing = {
		walks: { on: walk_of(on), off: walk_of(off) },
		context,
		is_cells: look.is_cells,
	}
	const found: Array<BoundaryDiff> = []

	for (let at_ms = 0; at_ms < seconds * MS_PER_SECOND; at_ms += TICK_MS) {
		const boundary = boundary_at(comparing, at_ms)

		if (boundary !== undefined) found.push(boundary)
	}

	return found
}

const board_smooth_boundary = { boundaries }

export { board_smooth_boundary }
export type { BoundaryDiff, CellDiff }
