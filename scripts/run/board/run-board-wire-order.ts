// joshuafolkken/kit#9182: how a keyed row list's rows came, went or moved, said for a change
// (`run-board-wire-diff.ts`). Rows that only came and went, the rest keeping their order, are said as
// each new row with the key of the row it follows (`$add`: `[after, row]`, `after` null for the first
// place) and each gone row's key (`$del`); only rows that moved say the whole order (`$order`) with the
// new rows by key (`$new`).

type Key = string | number
type Fields = Readonly<Record<string, unknown>>
type KeyOf = (row: unknown) => Key | undefined

interface Edit {
	$add?: ReadonlyArray<readonly [Key | null, unknown]>
	$del?: ReadonlyArray<Key>
}

interface Order {
	$order: ReadonlyArray<Key>
	$new: Fields
}

type OrderChange = Edit | Order

function is_fields(value: unknown): value is Fields {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function same_keys(left: ReadonlyArray<unknown>, right: ReadonlyArray<unknown>): boolean {
	return left.length === right.length && left.every((key, index) => key === right[index])
}

// The new rows, each with the key of the row before it in `next`.
function added(
	next: ReadonlyArray<unknown>,
	known: ReadonlySet<unknown>,
	key_of: KeyOf,
): Array<readonly [Key | null, unknown]> {
	return next.flatMap((row, index) => {
		if (known.has(key_of(row))) return []

		return [[index === 0 ? null : (key_of(next[index - 1]) ?? null), row] as const]
	})
}

function edit_of(
	previous: ReadonlyArray<unknown>,
	next: ReadonlyArray<unknown>,
	key_of: KeyOf,
): Edit {
	const known = new Set(previous.map((row) => key_of(row)))
	const kept = new Set(next.map((row) => key_of(row)))
	const rows = added(next, known, key_of)
	const gone = previous.map((row) => key_of(row)).filter((key) => !kept.has(key))

	return {
		...(rows.length > 0 && { $add: rows }),
		...(gone.length > 0 && { $del: gone.filter((key) => key !== undefined) }),
	}
}

function order_of(
	previous: ReadonlyArray<unknown>,
	next: ReadonlyArray<unknown>,
	key_of: KeyOf,
): Order {
	const known = new Set(previous.map((row) => key_of(row)))
	const fresh = next.filter((row) => !known.has(key_of(row)))

	return {
		$order: next.map((row) => key_of(row) ?? ''),
		$new: Object.fromEntries(fresh.map((row) => [String(key_of(row)), row])),
	}
}

// The change from `previous` to `next`, none where their keys stand as they stood.
function change_of(
	previous: ReadonlyArray<unknown>,
	next: ReadonlyArray<unknown>,
	key_of: KeyOf,
): OrderChange | undefined {
	const before = previous.map((row) => key_of(row))
	const after = next.map((row) => key_of(row))

	if (same_keys(before, after)) return undefined
	const kept_before = before.filter((key) => after.includes(key))
	const kept_after = after.filter((key) => before.includes(key))

	return same_keys(kept_before, kept_after)
		? edit_of(previous, next, key_of)
		: order_of(previous, next, key_of)
}

function is_change(value: unknown): value is OrderChange {
	if (!is_fields(value)) return false

	return (
		Array.isArray(value['$add']) || Array.isArray(value['$del']) || Array.isArray(value['$order'])
	)
}

function inserted(
	rows: Array<unknown>,
	[after, row]: readonly [Key | null, unknown],
	key_of: KeyOf,
): void {
	const at = after === null ? 0 : rows.findIndex((each) => key_of(each) === after) + 1

	rows.splice(at, 0, row)
}

function edited(list: ReadonlyArray<unknown>, edit: Edit, key_of: KeyOf): Array<unknown> {
	const gone = new Set(edit.$del)
	const rows = list.filter((row) => !gone.has(key_of(row) ?? ''))

	for (const pair of edit.$add ?? []) inserted(rows, pair, key_of)

	return rows
}

function reordered(list: ReadonlyArray<unknown>, order: Order, key_of: KeyOf): Array<unknown> {
	const before = new Map(list.map((row) => [String(key_of(row)), row]))

	return order.$order.map((key) => before.get(String(key)) ?? order.$new[String(key)])
}

// `list` with `change` laid over it.
function applied(list: unknown, change: OrderChange, key_of: KeyOf): Array<unknown> {
	const rows: ReadonlyArray<unknown> = Array.isArray(list) ? list : []

	return '$order' in change ? reordered(rows, change, key_of) : edited(rows, change, key_of)
}

const run_board_wire_order = { applied, change_of, is_change }

export { run_board_wire_order }
export type { Key, OrderChange }
