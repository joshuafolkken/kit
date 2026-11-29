import { run_board_wire_codec } from './run-board-wire-codec'

// joshuafolkken/kit#9182: what changed between two projections of a round (`run-board-wire.ts`), and
// that change laid over the first — one structural diff and one patch for every part of the payload,
// so after a joiner's whole snapshot a round costs only what moved in it. An op sets a value at a path
// or, with no value, removes it. A path steps through an object by its keys, through a list of rows by
// each row's own key (`#<key>`: an issue's number, a throughput row's label), and through any other
// list by index where its length held. A keyed list whose rows came, went or moved is said once as its
// keys in order, its new rows whole (`{$o, $n}`); a row kept is diffed field by field. A list without
// keys that changed its length, a `Map` or a `Set` that changed, is sent whole.

type Segment = string | number
type Path = ReadonlyArray<Segment>
type Op = readonly [Path] | readonly [Path, unknown]
type Key = string | number
type Fields = Readonly<Record<string, unknown>>

// A keyed list's new order and the rows it did not have, by key.
interface Order {
	$o: ReadonlyArray<Key>
	$n: Fields
}

// Where a diff stands: its path, the ops so far, and the step it recurses by.
interface At {
	path: Path
	ops: Array<Op>
	into: (previous: unknown, next: unknown, at: At) => void
}

const KEYED = '#'
const NO_KEY = undefined

function is_plain(value: unknown): value is Fields {
	const is_object = typeof value === 'object' && value !== null && !Array.isArray(value)

	return is_object && !(value instanceof Map) && !(value instanceof Set)
}

function key_like(value: unknown): Key | undefined {
	return typeof value === 'string' || typeof value === 'number' ? value : NO_KEY
}

function wrapped_key(row: unknown): Key | undefined {
	return is_plain(row) ? key_like(row['number']) : NO_KEY
}

// A row's own key: its issue number, the issue of the row it wraps, else its label.
function key_of(value: unknown): Key | undefined {
	if (!is_plain(value)) return NO_KEY

	return key_like(value['number']) ?? wrapped_key(value['row']) ?? key_like(value['label'])
}

// Whether every row has a key and no two share one.
function is_keyed(list: ReadonlyArray<unknown>): boolean {
	const keys = list.map((item) => key_of(item))

	return !keys.includes(NO_KEY) && new Set(keys).size === keys.length
}

function same(left: unknown, right: unknown): boolean {
	if (left === right) return true
	if (typeof left !== 'object' || typeof right !== 'object') return false

	return run_board_wire_codec.encode(left) === run_board_wire_codec.encode(right)
}

function segment_of(row: unknown): string {
	return `${KEYED}${String(key_of(row))}`
}

function step(at: At, segment: Segment): At {
	return { ...at, path: [...at.path, segment] }
}

function order_of(
	previous: ReadonlyArray<unknown>,
	next: ReadonlyArray<unknown>,
): Order | undefined {
	const keys = next.map((row) => key_of(row) ?? '')

	if (
		same(
			previous.map((row) => key_of(row)),
			keys,
		)
	) {
		return undefined
	}

	const known = new Set(previous.map((row) => key_of(row)))
	const added = next.filter((row) => !known.has(key_of(row)))

	return { $o: keys, $n: Object.fromEntries(added.map((row) => [String(key_of(row)), row])) }
}

// A keyed list's change: its order and new rows where they changed, then each kept row's own.
function keyed_ops(previous: ReadonlyArray<unknown>, next: ReadonlyArray<unknown>, at: At): void {
	const order = order_of(previous, next)
	const before = new Map(previous.map((row) => [key_of(row), row]))

	if (order !== undefined) at.ops.push([at.path, order])

	for (const row of next) {
		if (before.has(key_of(row))) at.into(before.get(key_of(row)), row, step(at, segment_of(row)))
	}
}

function list_ops(previous: ReadonlyArray<unknown>, next: ReadonlyArray<unknown>, at: At): void {
	if (is_keyed(previous) && is_keyed(next)) {
		keyed_ops(previous, next, at)

		return
	}

	if (previous.length !== next.length) {
		at.ops.push([at.path, next])

		return
	}

	for (const [index, item] of next.entries()) at.into(previous[index], item, step(at, index))
}

function is_gone(previous: Fields, next: Fields, key: string): boolean {
	return previous[key] !== undefined && next[key] === undefined
}

function record_ops(previous: Fields, next: Fields, at: At): void {
	for (const [key, value] of Object.entries(next)) {
		if (value !== undefined) at.into(previous[key], value, step(at, key))
	}

	const gone = Object.keys(previous).filter((key) => is_gone(previous, next, key))

	for (const key of gone) at.ops.push([[...at.path, key]])
}

function is_both_lists(previous: unknown, next: unknown): boolean {
	return Array.isArray(previous) && Array.isArray(next)
}

// Two values of one shape diffed inside; any other change set whole.
function shaped_ops(previous: unknown, next: unknown, at: At): boolean {
	if (is_both_lists(previous, next)) {
		list_ops(previous as Array<unknown>, next as Array<unknown>, at)
	} else if (is_plain(previous) && is_plain(next)) record_ops(previous, next, at)
	else return false

	return true
}

function diff_into(previous: unknown, next: unknown, at: At): void {
	if (previous === next || shaped_ops(previous, next, at)) return
	if (!same(previous, next)) at.ops.push([at.path, next])
}

// The ops that turn `previous` into `next`; none where nothing changed.
function diff(previous: unknown, next: unknown): Array<Op> {
	const at: At = { path: [], ops: [], into: diff_into }

	diff_into(previous, next, at)

	return at.ops
}

function is_order(value: unknown): value is Order {
	return is_plain(value) && Array.isArray(value['$o']) && is_plain(value['$n'])
}

function ordered(list: unknown, order: Order): Array<unknown> {
	const rows: ReadonlyArray<unknown> = Array.isArray(list) ? list : []
	const before = new Map<string, unknown>(rows.map((row) => [String(key_of(row)), row]))

	return order.$o.map((key) => before.get(String(key)) ?? order.$n[String(key)])
}

// The index a step names in a list: a row's key, else the index itself.
function index_in(list: ReadonlyArray<unknown>, segment: Segment): number {
	if (typeof segment === 'number') return segment

	return list.findIndex((row) => segment_of(row) === segment)
}

function in_list(list: ReadonlyArray<unknown>, segment: Segment, value: unknown): Array<unknown> {
	const copy = [...list]

	copy[index_in(list, segment)] = value

	return copy
}

// `container` with `segment` set to `value`, or removed where there is none; a copy, the input
// untouched.
function stepped(
	container: unknown,
	segment: Segment,
	value: unknown,
	is_removed: boolean,
): unknown {
	if (Array.isArray(container)) return in_list(container, segment, value)
	const copy: Record<string, unknown> = { ...(is_plain(container) && container) }

	if (is_removed) Reflect.deleteProperty(copy, String(segment))
	else copy[String(segment)] = value

	return copy
}

function child_of(container: unknown, segment: Segment): unknown {
	if (Array.isArray(container)) return container[index_in(container, segment)]

	return is_plain(container) ? container[String(segment)] : undefined
}

function set_here(root: unknown, op: Op): unknown {
	const [, value] = op

	return is_order(value) ? ordered(root, value) : value
}

// `root` with one op laid over it, every container on its path copied.
function applied(root: unknown, path: Path, op: Op): unknown {
	const [segment, ...rest] = path

	if (segment === undefined) return set_here(root, op)
	if (rest.length === 0 && op.length === 1) return stepped(root, segment, undefined, true)

	return stepped(root, segment, applied(child_of(root, segment), rest, op), false)
}

// `previous` with `ops` laid over it: the projection `diff` was given as its `next`.
function patch(previous: unknown, ops: ReadonlyArray<Op>): unknown {
	let root = previous

	for (const op of ops) root = applied(root, op[0], op)

	return root
}

const run_board_wire_diff = { diff, patch }

export { run_board_wire_diff }
export type { Op }
