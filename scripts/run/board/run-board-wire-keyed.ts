import type { WireLayout, WireRow } from './run-board-wire-rows'

// joshuafolkken/kit#9182: a list of rows as it crosses the wire (`run-board-wire.ts`): an object of the
// rows by each one's own key — an issue's number, the issue a queued or single entry wraps, an epic's
// number — beside the keys in order as `<name>_order`. A change (`run-board-wire-diff.ts`) then says a
// changed row by its key and only what changed in it, a new row by its key whole, a gone row by its key
// as `null`, and the order whole where it changed. `listed` reads the list back in its order.

type Key = number | string
type Keyed<Row> = Readonly<Record<string, Row>>
type Entry = readonly [string, unknown]

const ORDER = '_order'
// The layout's lists of plain rows, in the order the layout lists them.
const ROW_LISTS = ['active', 'people', 'unreached', 'blockers', 'earlier'] as const

type RowListName = (typeof ROW_LISTS)[number]

interface WireEpic {
	kind: 'epic'
	epic: number
	title: string | undefined
	rows: Keyed<WireRow>
	rows_order: ReadonlyArray<number>
}

type WireQueued = WireEpic | { kind: 'row'; row: WireRow }
type QueuedEntry = WireLayout['queued'][number]
type SingleEntry = NonNullable<WireLayout['singles']>[number]

// A list of `Row` by key, and its keys in order, under `N` and `<N>_order`.
type ListsOf<N extends string, Row, K extends Key = number> = Partial<Record<N, Keyed<Row>>> & {
	[Name in N as `${Name}${typeof ORDER}`]?: ReadonlyArray<K>
}

type WireLists = ListsOf<RowListName, WireRow> &
	ListsOf<'queued', WireQueued> &
	ListsOf<'singles', SingleEntry>

function keyed<Row>(rows: ReadonlyArray<Row>, key_of: (row: Row) => Key): Keyed<Row> {
	return Object.fromEntries(rows.map((row) => [String(key_of(row)), row]))
}

// The rows `order` names, in its order.
function listed<Row>(rows: Keyed<Row> | undefined, order: ReadonlyArray<Key>): Array<Row> {
	return order.flatMap((key) => {
		const row = rows?.[String(key)]

		return row === undefined ? [] : [row]
	})
}

// `rows` under `name` by key, and its keys in order beside it; nothing where the list is absent.
function entries_of<Row>(
	name: string,
	rows: ReadonlyArray<Row> | undefined,
	key_of: (row: Row) => Key,
): Array<Entry> {
	if (rows === undefined) return []

	return [
		[name, keyed(rows, key_of)],
		[`${name}${ORDER}`, rows.map((row) => key_of(row))],
	]
}

// A list read back from its rows and its order, `undefined` where no order was sent.
function list_at<Row>(
	rows: Keyed<Row> | undefined,
	order: ReadonlyArray<Key> | undefined,
): Array<Row> | undefined {
	return order === undefined ? undefined : listed(rows, order)
}

function row_key(row: WireRow): number {
	return row.number
}

function wrapped_key(entry: { row: WireRow }): number {
	return entry.row.number
}

function queued_key(entry: QueuedEntry | WireQueued): number {
	return entry.kind === 'row' ? entry.row.number : entry.epic
}

function queued_out(entry: QueuedEntry): WireQueued {
	if (entry.kind === 'row') return entry
	const { rows, ...epic } = entry

	return { ...epic, rows: keyed(rows, row_key), rows_order: rows.map((row) => row.number) }
}

function queued_in(entry: WireQueued): QueuedEntry {
	if (entry.kind === 'row') return entry
	const { rows, rows_order, ...epic } = entry

	return { ...epic, rows: listed(rows, rows_order) }
}

// The layout's lists, each by key with its order.
function lists_of(layout: WireLayout | undefined): WireLists {
	if (layout === undefined) return {}
	const rows = ROW_LISTS.flatMap((name) => entries_of(name, layout[name], row_key))
	const queued = layout.queued.map((entry) => queued_out(entry))
	const entries = [
		...rows,
		...entries_of('queued', queued, queued_key),
		...entries_of('singles', layout.singles, wrapped_key),
	]

	return Object.fromEntries(entries)
}

function optional_lists(lists: WireLists): Partial<WireLayout> {
	const blockers = list_at(lists.blockers, lists.blockers_order)
	const earlier = list_at(lists.earlier, lists.earlier_order)
	const singles = list_at(lists.singles, lists.singles_order)

	return {
		...(blockers !== undefined && { blockers }),
		...(earlier !== undefined && { earlier }),
		...(singles !== undefined && { singles }),
	}
}

// The layout the lists were made of; none where no `active` list was sent, as none is without a layout.
function layout_of(lists: WireLists): WireLayout | undefined {
	const active = list_at(lists.active, lists.active_order)

	if (active === undefined) return undefined
	const queued = list_at(lists.queued, lists.queued_order) ?? []

	return {
		active,
		queued: queued.map((entry) => queued_in(entry)),
		people: list_at(lists.people, lists.people_order) ?? [],
		unreached: list_at(lists.unreached, lists.unreached_order) ?? [],
		...optional_lists(lists),
	}
}

const run_board_wire_keyed = { entries_of, layout_of, list_at, lists_of }

export { run_board_wire_keyed }
export type { Keyed, ListsOf, WireLists }
