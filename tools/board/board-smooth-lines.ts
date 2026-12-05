import type { BoundaryDiff, CellDiff } from './board-smooth-boundary'
import { board_smooth_exceptions, type Accepted, type Kind } from './board-smooth-exceptions'
import { board_smooth_record, type Figures, type Saved } from './board-smooth-record'

// `josh board:smooth-check`'s output: a line per theme × scene as it ends, the differing cells when
// asked, and the summary — what differs, against a saved run what changed, and what it does not measure.

const KEY_WIDTH = 16
const ACCEPTED: ReadonlyArray<Accepted> = board_smooth_exceptions.EXCEPTIONS.map(({ kind }) => kind)
const NOT_MEASURED = [
	'not measured: CPU or wall time (the clock is virtual; `josh board:bench` measures CPU),',
	'the look (see it: board-theme SKILL.md → "4. Show it")',
].join(' ')

// One theme × scene checked: its figures with smoothness on and off, and the boundaries that differ.
interface Checked {
	key: string
	on: Figures
	off: Figures
	differs: Array<BoundaryDiff>
}

function pair(on: number, off: number): string {
	return `${String(on)}/${String(off)}`
}

// An accepted kind as the output names it: 'row_tail' → 'row tail'.
function label_of(kind: Accepted): string {
	return kind.replaceAll('_', ' ')
}

// The boundaries with a cell of `kind`.
function with_kind(differs: ReadonlyArray<BoundaryDiff>, kind: Kind): Array<BoundaryDiff> {
	return differs.filter(({ counts }) => counts[kind] > 0)
}

// ' (accepted: wash 13, row tail 8)' from each accepted kind's count; '' where none is above 0.
function accepted_note(count: (kind: Accepted) => number): string {
	const named = ACCEPTED.map((kind) => ({ kind, total: count(kind) }))
		.filter(({ total }) => total > 0)
		.map(({ kind, total }) => `${label_of(kind)} ${String(total)}`)

	return named.length === 0 ? '' : ` (accepted: ${named.join(', ')})`
}

// Equal or differing at the boundaries, by real differences alone; the accepted ones by boundaries.
function boundary_text(differs: ReadonlyArray<BoundaryDiff>): string {
	const real = with_kind(differs, 'real')
	const [first] = real
	const accepted = accepted_note((kind) => with_kind(differs, kind).length)

	if (first === undefined) return `boundaries EQUAL${accepted}`

	return `boundaries DIFFER ${String(real.length)} from ${String(first.at_ms)} ms${accepted}`
}

function against_text(one: Checked, saved: Saved | undefined): string {
	if (saved === undefined) return ''
	const off = board_smooth_record.verdict(saved, one.key, 'off', one.off.hash)
	const on = board_smooth_record.verdict(saved, one.key, 'on', one.on.hash)

	return `  saved: off ${off} on ${on}`
}

// `one` as a line: on/off frames, bytes and frames closer than the frame time, then its boundaries.
function line_of(one: Checked, saved: Saved | undefined): string {
	const { on, off } = one
	const figures = `frames ${pair(on.frames, off.frames)} bytes ${pair(on.bytes, off.bytes)}`
	const close = `close ${pair(on.close, off.close)}`

	return `${one.key.padEnd(KEY_WIDTH)}${figures} ${close}  ${boundary_text(one.differs)}${against_text(one, saved)}`
}

// A differing cell, marked real or with the exception that accepts it.
function cell_text(at_ms: number, cell: CellDiff): string {
	const where = `${String(at_ms)} ms r${String(cell.row)} c${String(cell.column)}`
	const mark = cell.kind === 'real' ? 'REAL' : `accepted ${label_of(cell.kind)}`

	return `  ${where} ${mark} on ${JSON.stringify(cell.on)} off ${JSON.stringify(cell.off)}`
}

// Every differing cell of `one`, a line each.
function cell_lines(one: Checked): Array<string> {
	return one.differs.flatMap(({ at_ms, cells }) => cells.map((cell) => cell_text(at_ms, cell)))
}

function changed(found: ReadonlyArray<Checked>, saved: Saved, mode: 'off' | 'on'): Array<string> {
	const diff = found.filter(
		(one) => board_smooth_record.verdict(saved, one.key, mode, one[mode].hash) === 'DIFF',
	)

	return diff.map(({ key }) => key)
}

function listed(label: string, keys: ReadonlyArray<string>, of: number): string {
	const names = keys.length === 0 ? '' : ` (${keys.join(', ')})`

	return `${label}: ${String(keys.length)} of ${String(of)}${names}`
}

// The summary and whether nothing differs: no boundary, and no smoothness-off write against `saved`.
function summary(
	found: ReadonlyArray<Checked>,
	saved: Saved | undefined,
): { lines: Array<string>; is_clean: boolean } {
	const differing = found
		.filter(({ differs }) => with_kind(differs, 'real').length > 0)
		.map(({ key }) => key)
	const accepted = accepted_note(
		(kind) => found.filter(({ differs }) => with_kind(differs, kind).length > 0).length,
	)
	const lines = [`${listed('boundaries differ', differing, found.length)}${accepted}`]
	const off = saved === undefined ? [] : changed(found, saved, 'off')

	if (saved !== undefined) {
		lines.push(
			listed('saved: off DIFF', off, found.length),
			listed('saved: on DIFF', changed(found, saved, 'on'), found.length),
		)
	}

	lines.push(NOT_MEASURED)

	return { lines, is_clean: differing.length === 0 && off.length === 0 }
}

// The run as `--save` keeps it.
function record_of(found: ReadonlyArray<Checked>, seconds: number): Saved {
	const runs = Object.fromEntries(
		found.map(({ key, on, off }) => [key, { off: off.hash, on: on.hash }]),
	)

	return { seconds, runs }
}

const board_smooth_lines = { cell_lines, line_of, record_of, summary }

export { board_smooth_lines }
export type { Checked }
