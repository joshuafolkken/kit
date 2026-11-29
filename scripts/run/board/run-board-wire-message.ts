import type { SectionKey } from './run-board-fit'
import type { Icons } from './run-board-icons'
import type { Theme } from './run-board-theme-defs'
import type { WireRound } from './run-board-wire'
import type { Op } from './run-board-wire-diff'

// joshuafolkken/kit#9182: what a served board's server and a browser drawing the board say, each
// message one text of the codec (`run-board-wire-codec.ts`). The browser says `draw` once as its
// socket opens, and nothing else unless its page shows `?stats` (`ping`). The server answers with
// `hello` — the version, what the launch says a browser starts from where it kept nothing, and the
// round as it stands — and from then on one `round` per change, carrying only what changed
// (`run-board-serve-wire.ts`). Every browser gets the same messages.

const WIRE_VERSION = 1
const HELLO_KIND = 'hello' as const
const ROUND_KIND = 'round' as const
const DRAW_KIND = 'draw' as const
const PING_KIND = 'ping' as const
const PONG_KIND = 'pong' as const

// What the launch says a browser starts from where it kept nothing: the server's own store's.
interface Launch {
	theme: Theme | ''
	icons: Icons | undefined
	sound: boolean
	folded: ReadonlyArray<SectionKey>
}

// The whole round as it stands, none before the server read one, and the count of the change it is
// at, which the next `round` follows.
interface Hello extends Launch {
	type: typeof HELLO_KIND
	version: number
	seq: number
	round?: WireRound | undefined
}

// One change: what differs from the round the last message left (`run-board-wire-diff.ts`), counted.
interface RoundMessage {
	type: typeof ROUND_KIND
	seq: number
	ops: ReadonlyArray<Op>
}

interface Pong {
	type: typeof PONG_KIND
	at: number
}

// A message of `kind`: the server is the board's own, so its shape is what it sends.
function is_said<Message extends { type: string }>(
	value: unknown,
	kind: Message['type'],
): value is Message {
	return typeof value === 'object' && value !== null && Reflect.get(value, 'type') === kind
}

const run_board_wire_message = {
	DRAW_KIND,
	HELLO_KIND,
	PING_KIND,
	PONG_KIND,
	ROUND_KIND,
	WIRE_VERSION,
	is_said,
}

export { run_board_wire_message }
export type { Hello, Launch, Pong, RoundMessage }
