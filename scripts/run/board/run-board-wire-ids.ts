import type { Op } from './run-board-wire-diff'
import { run_board_wire_fields } from './run-board-wire-fields'
import { run_board_wire_names } from './run-board-wire-names'

// joshuafolkken/kit#9182: a change's paths as short numbers (`run-board-wire-diff.ts` → `Op`). Both
// sides build one table of path fragments from the same field lists (`run-board-wire-fields.ts`,
// `run-board-wire-names.ts`) — nothing of it is sent — and a path is said as the table's ids of its
// longest known fragments, a segment the table lacks as itself: a name or a row's `#<key>` as text,
// a list's index `i` as `-(i + 1)`. One id alone is said bare. `DIGEST` names the table, so a build
// whose table differs carries another wire version (`run-board-wire-message.ts`).

type Segment = string | number
type Token = string | number
type Address = number | ReadonlyArray<Token>
// An op on the wire: its address, and its value unless it removes.
type WireOp = readonly [Address] | readonly [Address, unknown]

const { DISPLAY_SENT, HEADER_SENT } = run_board_wire_names_header()
const NAMES = run_board_wire_names
const FAST = ['fast']
const SLOW = ['slow']
const DISPLAY = [...SLOW, 'display']
const HEADER = [...DISPLAY, 'header']
const EXTRA_NAMES = ['row', 'text']
// FNV-1a, 32 bits: the table's digest.
const FNV_OFFSET = 0x81_1c_9d_c5
const FNV_PRIME = 0x01_00_01_93
const HEX = 16

function run_board_wire_names_header(): {
	DISPLAY_SENT: ReadonlyArray<string>
	HEADER_SENT: ReadonlyArray<string>
} {
	return {
		DISPLAY_SENT: run_board_wire_fields.DISPLAY_SENT,
		HEADER_SENT: run_board_wire_fields.HEADER_SENT,
	}
}

function under(base: ReadonlyArray<string>, names: ReadonlyArray<string>): Array<Array<string>> {
	return names.map((name) => [...base, name])
}

// Every fragment, most frequent first: the gauges, the parts, the header, then any single name.
function fragments_of(): Array<ReadonlyArray<string>> {
	const all = [
		...under([...FAST, 'gauges'], NAMES.GAUGES),
		FAST,
		SLOW,
		DISPLAY,
		HEADER,
		...under(FAST, NAMES.FAST),
		...under(SLOW, NAMES.SLOW),
		...under(DISPLAY, DISPLAY_SENT),
		...under(HEADER, HEADER_SENT),
		...under([...HEADER, 'activity'], NAMES.ACTIVITY),
		...under([...HEADER, 'notice'], NAMES.NOTICE),
		...under([...HEADER, 'notice', 'cause'], NAMES.CAUSE),
		...under([...HEADER, 'layout'], NAMES.LAYOUT),
		...under([...SLOW, 'cue'], NAMES.CUE),
		...under(['status'], NAMES.STATUS),
		...under(
			[],
			[
				...NAMES.ROW,
				...NAMES.QUEUED,
				...NAMES.STATUS,
				...NAMES.ACTIVITY,
				...NAMES.NOTICE,
				...EXTRA_NAMES,
			],
		),
	]
	const seen = new Set<string>()

	return all.filter((fragment) => {
		const key = JSON.stringify(fragment)
		const is_new = !seen.has(key)

		seen.add(key)

		return is_new
	})
}

const TABLE = fragments_of()
const IDS = new Map(TABLE.map((fragment, id) => [JSON.stringify(fragment), id]))
const LONGEST = Math.max(...TABLE.map((fragment) => fragment.length))

function digest_of(text: string): string {
	let hash = FNV_OFFSET

	for (const code of text) hash = Math.imul(hash ^ (code.codePointAt(0) ?? 0), FNV_PRIME) >>> 0

	return hash.toString(HEX)
}

const DIGEST = digest_of(JSON.stringify(TABLE))

// The id of the longest fragment the path holds from `at`, with its length; none for a lone segment.
function longest_at(
	path: ReadonlyArray<Segment>,
	at: number,
): readonly [number, number] | undefined {
	for (let length = Math.min(LONGEST, path.length - at); length > 0; length -= 1) {
		const id = IDS.get(JSON.stringify(path.slice(at, at + length)))

		if (id !== undefined) return [id, length]
	}

	return undefined
}

function lone(segment: Segment | undefined): Token {
	return typeof segment === 'number' ? -(segment + 1) : (segment ?? '')
}

function tokens_of(path: ReadonlyArray<Segment>): Array<Token> {
	const tokens: Array<Token> = []
	let at = 0

	while (at < path.length) {
		const found = longest_at(path, at)

		tokens.push(found?.[0] ?? lone(path[at]))
		at += found?.[1] ?? 1
	}

	return tokens
}

function address_of(path: ReadonlyArray<Segment>): Address {
	const tokens = tokens_of(path)
	const [only] = tokens

	return tokens.length === 1 && typeof only === 'number' && only >= 0 ? only : tokens
}

function segments_of(token: Token): ReadonlyArray<Segment> {
	if (typeof token === 'string') return [token]

	return token < 0 ? [-token - 1] : (TABLE[token] ?? [])
}

function path_of(address: Address): Array<Segment> {
	const tokens = typeof address === 'number' ? [address] : address

	return tokens.flatMap((token) => segments_of(token))
}

function compact(ops: ReadonlyArray<Op>): Array<WireOp> {
	return ops.map((op) => (op.length === 1 ? [address_of(op[0])] : [address_of(op[0]), op[1]]))
}

function expand(ops: ReadonlyArray<WireOp>): Array<Op> {
	return ops.map((op) => (op.length === 1 ? [path_of(op[0])] : [path_of(op[0]), op[1]]))
}

const run_board_wire_ids = { DIGEST, TABLE, compact, expand }

export { run_board_wire_ids }
export type { WireOp }
