// joshuafolkken/kit#9182: what changed between two projections of a round (`run-board-wire.ts`), said
// as the part of the projection that changed, in the projection's own shape — a merge patch. A field
// that changed is said at its place with its new value; an object that changed inside is said with only
// what changed in it; a field gone is `null`; a list that changed is said whole. `merge` lays such a
// change over the projection it was taken from. A projection holds no `null` (`plain`), so `null` says
// only "gone".

type Fields = Readonly<Record<string, unknown>>
type Entry = readonly [string, unknown]
// One field's change: an object's own change, any other value whole; `undefined` for none.
type FieldChange = (previous: unknown, next: unknown) => unknown

// eslint-disable-next-line unicorn/no-null -- a merge patch says a field is gone with JSON's null
const GONE = null

function is_fields(value: unknown): value is Fields {
	return typeof value === 'object' && value !== GONE && !Array.isArray(value)
}

function is_container(value: unknown): value is object {
	return typeof value === 'object' && value !== GONE
}

function same(left: unknown, right: unknown): boolean {
	if (left === right) return true
	if (!is_container(left) || !is_container(right)) return false

	return JSON.stringify(left) === JSON.stringify(right)
}

function changed_fields(previous: Fields, next: Fields, change_of: FieldChange): Array<Entry> {
	const changes = Object.entries(next).map(([key, value]): Entry => [
		key,
		change_of(previous[key], value),
	])

	return changes.filter(([, change]) => change !== undefined)
}

function gone_fields(previous: Fields, next: Fields): Array<Entry> {
	const gone = Object.keys(previous).filter((key) => next[key] === undefined)

	return gone.map((key): Entry => [key, GONE])
}

function field_change(previous: unknown, next: unknown): unknown {
	if (!is_fields(previous) || !is_fields(next)) return same(previous, next) ? undefined : next
	const change = [...changed_fields(previous, next, field_change), ...gone_fields(previous, next)]

	return change.length === 0 ? undefined : Object.fromEntries(change)
}

// The change that turns `previous` into `next`: the whole of `next` where there was none before, and
// `undefined` where nothing changed.
function diff(previous: unknown, next: object): Fields | undefined {
	if (!is_fields(previous)) return { ...next }

	return field_change(previous, next) as Fields | undefined
}

// `previous` with `change` laid over it, a copy, the input untouched: the projection `diff` was given as
// its `next`.
function merge(previous: unknown, change: unknown): unknown {
	if (!is_fields(change)) return change
	const base: Fields = is_fields(previous) ? previous : {}
	const kept = Object.entries(base).filter(([key]) => change[key] !== GONE)
	const laid = Object.entries(change)
		.filter(([, value]) => value !== GONE)
		.map(([key, value]): Entry => [key, merge(base[key], value)])

	return Object.fromEntries([...kept, ...laid])
}

function is_refused(value: unknown): boolean {
	const is_typed = value instanceof Map || value instanceof Set || value === GONE

	return is_typed || (typeof value === 'number' && !Number.isFinite(value))
}

// `value` as JSON says it — every `undefined` field left out — so a projection reads the same in the
// process that made it and in a browser that parsed it. A value JSON cannot say as it is — a `Map`, a
// `Set`, a number with no JSON word, or a `null`, which a change keeps for "gone" — throws, naming where
// it stands: the projection turns each one it carries into a plain value first.
function plain(value: unknown, at = 'round'): unknown {
	if (is_refused(value)) throw new Error(`run:board wire: ${at} has no plain JSON form`)
	if (Array.isArray(value)) return value.map((item, index) => plain(item, `${at}.${String(index)}`))
	if (!is_fields(value)) return value
	const kept = Object.entries(value).filter(([, field]) => field !== undefined)

	return Object.fromEntries(kept.map(([key, field]) => [key, plain(field, `${at}.${key}`)]))
}

const run_board_wire_diff = { diff, is_fields, merge, plain }

export { run_board_wire_diff }
export type { Fields }
