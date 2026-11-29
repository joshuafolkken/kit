// joshuafolkken/kit#9182: the text a served board's round crosses the socket as
// (`run-board-wire.ts`), transport only. JSON with what it cannot hold tagged — a `Map` as `{$m}`, a
// `Set` as `{$s}`, a number JSON has no word for as `{$n}` — and every long string the message repeats
// said once, in the table on its first line, and named by its place there as `{$k}`. A property that
// is `undefined` is left out, as `JSON.stringify` leaves it out, so what is decoded is the value with
// such properties absent. No value the board sends has a key starting `$`.

// The shortest string worth naming by its place rather than repeating.
const MIN_KEYED_LENGTH = 8
const SEEN_ONCE = 1
// Between the table and the value: JSON writes a newline inside a string escaped, never raw.
const LINE = '\n'
// A map's entry: its key and its value.
const ENTRY_LENGTH = 2

type Entries = Array<readonly [unknown, unknown]>

function is_object(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null
}

// What JSON holds of a value it cannot: the containers tagged, a non-finite number named.
function held(value: unknown): unknown {
	if (value instanceof Map) return { $m: [...value] }
	if (value instanceof Set) return { $s: [...value] }
	if (typeof value === 'number' && !Number.isFinite(value)) return { $n: String(value) }

	return value
}

function counter(counts: Map<string, number>): (key: string, value: unknown) => unknown {
	return (_key, value) => {
		if (typeof value === 'string' && value.length >= MIN_KEYED_LENGTH) {
			counts.set(value, (counts.get(value) ?? 0) + 1)
		}

		return held(value)
	}
}

function namer(table: ReadonlyMap<string, number>): (key: string, value: unknown) => unknown {
	return (_key, value) => {
		const place = typeof value === 'string' ? table.get(value) : undefined

		return place === undefined ? held(value) : { $k: place }
	}
}

function encode(value: unknown): string {
	const counts = new Map<string, number>()

	JSON.stringify(value, counter(counts))
	const repeated = [...counts].filter(([, count]) => count > SEEN_ONCE).map(([text]) => text)
	const table = new Map(repeated.map((text, index) => [text, index]))

	return `${JSON.stringify(repeated)}${LINE}${JSON.stringify(value, namer(table))}`
}

function is_entries(value: unknown): value is Entries {
	return (
		Array.isArray(value) &&
		value.every((entry) => Array.isArray(entry) && entry.length === ENTRY_LENGTH)
	)
}

function is_tagged(value: Readonly<Record<string, unknown>>): boolean {
	const keys = Object.keys(value)

	return keys.length === 1 && keys[0]?.startsWith('$') === true
}

// A tagged value read back; any other as it is.
function untagged(
	value: Readonly<Record<string, unknown>>,
	table: ReadonlyArray<unknown>,
): unknown {
	const { $m, $s, $n, $k } = value

	if (is_entries($m)) return new Map($m)
	if (Array.isArray($s)) return new Set($s)
	if (typeof $n === 'string') return Number($n)

	return typeof $k === 'number' ? table[$k] : value
}

function reviver(table: ReadonlyArray<unknown>): (key: string, value: unknown) => unknown {
	return (_key, value) => (is_object(value) && is_tagged(value) ? untagged(value, table) : value)
}

// The value `encode` was given, read back.
function decode(text: string): unknown {
	const at = text.indexOf(LINE)
	const table: unknown = JSON.parse(text.slice(0, at))

	return JSON.parse(text.slice(at + 1), reviver(Array.isArray(table) ? table : []))
}

const run_board_wire_codec = { decode, encode }

export { run_board_wire_codec }
