import type { BoardLayout, BoardRow } from '#scripts/run/board/run-board-layout-types'
import type { ItemState, ItemStatus } from '#scripts/run/board/run-board-status'

// joshuafolkken/kit#9182: a layout's rows as they cross the wire (`run-board-wire.ts`), each without what
// its draw can say again — no `waits` where it waits on nothing, and no `status.state` where it is the
// row's own `state`. `restored` puts both back, so the reassembled layout is deep-equal to the one
// projected; every row list of the layout goes through this one pair.

const NO_WAITS: ReadonlyArray<string> = []

type WireStatus = Omit<ItemStatus, 'state'> & { state?: ItemState | undefined }

type WireRow = Omit<BoardRow, 'status' | 'waits'> & {
	status: WireStatus | undefined
	waits?: ReadonlyArray<string> | undefined
}

// A queued entry and a layout over a row of either form.
type QueuedOf<Row> =
	| { kind: 'row'; row: Row }
	| { kind: 'epic'; epic: number; title: string | undefined; rows: Array<Row> }

interface LayoutOf<Row> {
	active: ReadonlyArray<Row>
	queued: ReadonlyArray<QueuedOf<Row>>
	people: ReadonlyArray<Row>
	unreached: ReadonlyArray<Row>
	blockers?: ReadonlyArray<Row> | undefined
	earlier?: ReadonlyArray<Row> | undefined
	singles?: ReadonlyArray<{ name: string; row: Row }> | undefined
}

type WireLayout = LayoutOf<WireRow>
// How a row crosses: trimmed on the way out, restored on the way in.
type Way<From, To> = (row: From) => To

function trimmed_status(row: BoardRow): WireStatus | undefined {
	const { status } = row

	if (status?.state !== row.state) return status
	const sent: WireStatus = { ...status }

	delete sent.state

	return sent
}

function trimmed_row(row: BoardRow): WireRow {
	const { waits, ...rest } = row
	const sent = { ...rest, status: trimmed_status(row) }

	return waits.length === 0 ? sent : { ...sent, waits }
}

function restored_row(row: WireRow): BoardRow {
	const { status, waits = NO_WAITS, ...rest } = row
	const full = status === undefined ? undefined : { ...status, state: status.state ?? row.state }

	return { ...rest, status: full, waits }
}

function rows_way<From, To>(rows: ReadonlyArray<From>, way: Way<From, To>): Array<To> {
	return rows.map((row) => way(row))
}

function queued_way<From, To>(entry: QueuedOf<From>, way: Way<From, To>): QueuedOf<To> {
	if (entry.kind === 'row') return { ...entry, row: way(entry.row) }

	return { ...entry, rows: rows_way(entry.rows, way) }
}

// The layout's optional lists through `way`; a list the layout leaves out stays out.
function optional_way<From, To>(layout: LayoutOf<From>, way: Way<From, To>): Partial<LayoutOf<To>> {
	const { blockers, earlier, singles } = layout

	return {
		...(blockers !== undefined && { blockers: rows_way(blockers, way) }),
		...(earlier !== undefined && { earlier: rows_way(earlier, way) }),
		...(singles !== undefined && {
			singles: singles.map((single) => ({ ...single, row: way(single.row) })),
		}),
	}
}

// Every row list of `layout` through `way`.
function layout_way<From, To>(layout: LayoutOf<From>, way: Way<From, To>): LayoutOf<To> {
	return {
		active: rows_way(layout.active, way),
		queued: layout.queued.map((entry) => queued_way(entry, way)),
		people: rows_way(layout.people, way),
		unreached: rows_way(layout.unreached, way),
		...optional_way(layout, way),
	}
}

function trimmed(layout: BoardLayout): WireLayout {
	return layout_way(layout, trimmed_row)
}

function restored(layout: WireLayout): BoardLayout {
	return layout_way(layout, restored_row)
}

const run_board_wire_rows = { restored, trimmed }

export { run_board_wire_rows }
export type { WireLayout, WireRow }
