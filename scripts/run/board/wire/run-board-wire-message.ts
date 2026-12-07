import type { SectionKey } from '#scripts/run/board/run-board-fit'
import type { Icons } from '#scripts/run/board/run-board-icons'
import type { Theme } from '#scripts/run/board/theme/run-board-theme-defs'
import type { WireRound } from './run-board-wire'
import { run_board_wire_diff, type Fields } from './run-board-wire-diff'

// joshuafolkken/kit#9182: what a served board's server and a browser drawing the board say, each
// message one plain JSON text. The browser says `draw` once as its socket opens, and nothing else
// unless its page shows `?stats` (`ping`). The server answers with `hello` — the version, what the
// launch says a browser starts from where it kept nothing (`launch`), and the round as it stands, its
// fields beside the message's own — and from then on one change per round that changed anything: the
// part of the round that changed, in the round's shape (`run-board-wire-diff.ts`), beside its count
// `seq` and nothing else. A message with no `type` is a change. A server stopped cleanly (Ctrl-C,
// SIGTERM, SIGHUP) says `stop`, nothing beside it, as its last message; a socket that closes without
// one was killed. A page older than `stop` drops it as a kind it does not know, so the wire version
// stays. Every browser gets the same messages.

const WIRE_VERSION = 2
const HELLO_KIND = 'hello' as const
const DRAW_KIND = 'draw' as const
const PING_KIND = 'ping' as const
const PONG_KIND = 'pong' as const
const STOP_KIND = 'stop' as const

// What the launch says a browser starts from where it kept nothing: the server's own store's.
interface Launch {
	theme: Theme | ''
	icons: Icons | undefined
	sound: boolean
	folded: ReadonlyArray<SectionKey>
}

// What a hello says of itself, beside the round: the count of the change it is at, which the next
// change follows.
interface HelloHead {
	type: typeof HELLO_KIND
	version: number
	seq: number
	launch: Launch
}

// The whole round as it stands, its fields none before the server read one.
type Hello = HelloHead & Partial<WireRound>

// One change: the part of the round that changed (`run-board-wire-diff.ts`), counted.
type Change = Fields & { seq: number }

interface Pong {
	type: typeof PONG_KIND
	at: number
}

interface Stop {
	type: typeof STOP_KIND
}

// The names a message says of itself, which no round field takes (`run-board-wire-names.ts`).
const OWN_NAMES: ReadonlySet<string> = new Set(['type', 'version', 'seq', 'launch'])

function is_object(value: unknown): value is Fields {
	return run_board_wire_diff.is_fields(value)
}

// A message of `kind`: the server is the board's own, so its shape is what it sends.
function is_said<Message extends { type: string }>(
	value: unknown,
	kind: Message['type'],
): value is Message {
	return is_object(value) && value['type'] === kind
}

function is_change(value: unknown): value is Change {
	return is_object(value) && value['type'] === undefined && typeof value['seq'] === 'number'
}

// The round's part of a hello or a change: the message's own names left out; `undefined` for a hello
// that carries no round.
function round_of(message: Change | Hello): Fields | undefined {
	const fields = Object.entries(message).filter(([name]) => !OWN_NAMES.has(name))

	return fields.length === 0 ? undefined : Object.fromEntries(fields)
}

function hello_text(head: Omit<HelloHead, 'type' | 'version'>, round: Fields | undefined): string {
	return JSON.stringify({ type: HELLO_KIND, version: WIRE_VERSION, ...head, ...round })
}

function change_text(seq: number, change: Fields): string {
	return JSON.stringify({ seq, ...change })
}

function stop_text(): string {
	return JSON.stringify({ type: STOP_KIND } satisfies Stop)
}

const run_board_wire_message = {
	DRAW_KIND,
	HELLO_KIND,
	PING_KIND,
	PONG_KIND,
	STOP_KIND,
	WIRE_VERSION,
	change_text,
	hello_text,
	is_change,
	is_said,
	round_of,
	stop_text,
}

export { run_board_wire_message }
export type { Change, Hello, Launch, Pong, Stop }
