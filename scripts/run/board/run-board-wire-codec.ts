// joshuafolkken/kit#9182: the text a served board's round crosses the socket as
// (`run-board-wire.ts`), transport only. JSON with what it cannot hold tagged — a `Map` as `{$m}`, a
// `Set` as `{$s}`, a number JSON has no word for as `{$n}` — and every long string the message repeats
// said once, in the tables on its first line, and named by its place there as `{$k}`; a field name it
// repeats likewise, written `~<place>`. A property that is `undefined` is left out, as
// `JSON.stringify` leaves it out, so what is decoded is the value with such properties absent. No value
// the board sends has a key starting `$` or `~`.

// The shortest string worth naming by its place rather than repeating.
const MIN_KEYED_LENGTH = 8
const SEEN_ONCE = 1
// Between the table and the value: JSON writes a newline inside a string escaped, never raw.
const LINE = '\n'
// A map's entry: its key and its value.
const ENTRY_LENGTH = 2
// The shortest field name worth naming by its place, and how a named one is written.
const MIN_NAMED_KEY_LENGTH = 4
const RENAMED = '~'
// A list's index, which JSON hands a replacer as a key.
const INDEX = /^\d+$/u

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

interface Counts {
	strings: Map<string, number>
	keys: Map<string, number>
}

interface Tables {
	strings: ReadonlyMap<string, number>
	keys: ReadonlyMap<string, number>
}

function counted(counts: Map<string, number>, text: string, shortest: number): void {
	if (text.length >= shortest) counts.set(text, (counts.get(text) ?? 0) + 1)
}

function counter(counts: Counts): (key: string, value: unknown) => unknown {
	return (key, value) => {
		if (typeof value === 'string') counted(counts.strings, value, MIN_KEYED_LENGTH)
		// A field left out — `undefined` — is no name written.
		if (value !== undefined && !INDEX.test(key)) counted(counts.keys, key, MIN_NAMED_KEY_LENGTH)

		return held(value)
	}
}

function is_plain_object(value: unknown): value is Readonly<Record<string, unknown>> {
	return is_object(value) && Object.getPrototypeOf(value) === Object.prototype
}

// An object with each field name the table holds said as `~<place>`.
function renamed(
	value: Readonly<Record<string, unknown>>,
	keys: ReadonlyMap<string, number>,
): unknown {
	return Object.fromEntries(
		Object.entries(value).map(([key, field]) => {
			const place = keys.get(key)

			return [place === undefined ? key : `${RENAMED}${String(place)}`, field]
		}),
	)
}

function namer(tables: Tables): (key: string, value: unknown) => unknown {
	return (_key, value) => {
		const place = typeof value === 'string' ? tables.strings.get(value) : undefined

		if (place !== undefined) return { $k: place }
		const kept = held(value)

		return is_plain_object(kept) ? renamed(kept, tables.keys) : kept
	}
}

function repeated_of(counts: Map<string, number>): Array<string> {
	return [...counts].filter(([, count]) => count > SEEN_ONCE).map(([text]) => text)
}

function places_of(texts: ReadonlyArray<string>): Map<string, number> {
	return new Map(texts.map((text, index) => [text, index]))
}

function encode(value: unknown): string {
	const counts: Counts = { strings: new Map(), keys: new Map() }

	JSON.stringify(value, counter(counts))
	const strings = repeated_of(counts.strings)
	const keys = repeated_of(counts.keys)
	const tables = { strings: places_of(strings), keys: places_of(keys) }

	return `${JSON.stringify([strings, keys])}${LINE}${JSON.stringify(value, namer(tables))}`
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

// An object with each `~<place>` field name read back as the name the table holds.
function named(value: Readonly<Record<string, unknown>>, keys: ReadonlyArray<unknown>): unknown {
	return Object.fromEntries(
		Object.entries(value).map(([key, field]) => {
			const name = key.startsWith(RENAMED) ? keys[Number(key.slice(RENAMED.length))] : key

			return [typeof name === 'string' ? name : key, field]
		}),
	)
}

function revived(
	value: Readonly<Record<string, unknown>>,
	strings: ReadonlyArray<unknown>,
	keys: ReadonlyArray<unknown>,
): unknown {
	if (is_tagged(value)) return untagged(value, strings)

	return Array.isArray(value) ? value : named(value, keys)
}

function reviver(
	strings: ReadonlyArray<unknown>,
	keys: ReadonlyArray<unknown>,
): (key: string, value: unknown) => unknown {
	return (_key, value) => (is_object(value) ? revived(value, strings, keys) : value)
}

function list_at(tables: unknown, index: number): ReadonlyArray<unknown> {
	const list: unknown = Array.isArray(tables) ? tables[index] : undefined

	return Array.isArray(list) ? list : []
}

// The value `encode` was given, read back.
function decode(text: string): unknown {
	const at = text.indexOf(LINE)
	const tables: unknown = JSON.parse(text.slice(0, at))

	return JSON.parse(text.slice(at + 1), reviver(list_at(tables, 0), list_at(tables, 1)))
}

const run_board_wire_codec = { decode, encode }

export { run_board_wire_codec }
