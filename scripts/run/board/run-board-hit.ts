import { run_board_fit } from './run-board-fit'
import { run_board_hit_mark } from './run-board-hit-mark'

// joshuafolkken/kit#9191: where on screen each marked span of the final fitted frame stands
// (`run-board-hit-mark.ts`), and the action a click on a cell takes. The places are read off the frame as
// drawn — its wraps and cuts already made — never worked out again here.

const { HEAD, MARK, OPEN, SPLIT } = run_board_hit_mark
const URL_ACTION = /^https?:\/\//u

// A span's action and where it stands: the screen row its line starts on (1-based) and its columns
// counted from that line's start, `to` past its last — a line wider than the pane wraps them on; a
// section head's span says so (`run-board-hit-mark.ts` → `headed`).
interface Hit {
	row: number
	from: number
	to: number
	action: string
	is_head?: boolean | undefined
}

// A cell a click lands on, 1-based.
interface Cell {
	row: number
	column: number
}

// The hits of the frame last drawn and the pane width its lines wrap at.
interface HitMap {
	hits: ReadonlyArray<Hit>
	columns: number
}

// Where the board keeps the last frame's hits for the clicks to read.
interface HitHolder {
	current: HitMap
}

type Opened = Pick<Hit, 'action' | 'from' | 'is_head'>

function is_url(action: string): boolean {
	return URL_ACTION.test(action)
}

// The span an open mark starts at `from`, a head's action read without its lead; none for a close.
function opened(token: string, from: number): Opened | undefined {
	if (!token.startsWith(OPEN)) return undefined
	const action = token.slice(OPEN.length, -SPLIT.length)

	return action.startsWith(HEAD)
		? { action: action.slice(HEAD.length), from, is_head: true }
		: { action, from }
}

// The span the last open mark started, closed at `to`.
function closed(open: Array<Opened>, row: number, to: number): Array<Hit> {
	const start = open.pop()

	return start === undefined ? [] : [{ row, ...start, to }]
}

function line_hits(line: string, row: number): Array<Hit> {
	const hits: Array<Hit> = []
	const open: Array<Opened> = []

	for (const match of line.matchAll(MARK)) {
		const at = run_board_fit.width_of(line.slice(0, match.index))
		const start = opened(match[0], at)

		if (start === undefined) hits.push(...closed(open, row, at))
		else open.push(start)
	}

	return hits
}

// Every span of `lines`, each line starting on the screen row `starts` holds for it.
function hits_in(lines: ReadonlyArray<string>, starts: ReadonlyArray<number>): Array<Hit> {
	return lines.flatMap((line, index) =>
		line.includes(OPEN) ? line_hits(line, starts[index] ?? 1) : [],
	)
}

function covers(hit: Hit, cell: Cell, columns: number): boolean {
	const offset = (cell.row - hit.row) * columns + cell.column - 1

	return offset >= hit.from && offset < hit.to
}

// What a click on `cell` does: a link's URL before the head it stands in, none off every span.
function action_at(map: HitMap, cell: Cell): string | undefined {
	const covering = map.hits.filter((hit) => covers(hit, cell, map.columns))

	return (covering.find((hit) => is_url(hit.action)) ?? covering[0])?.action
}

function holder_of(): HitHolder {
	return { current: { hits: [], columns: 1 } }
}

const run_board_hit = { action_at, hits_in, holder_of, is_url }

export { run_board_hit }
export type { Cell, Hit, HitHolder, HitMap }
