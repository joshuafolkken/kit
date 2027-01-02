import type { WireFast, WireRound } from './run-board-wire'

// joshuafolkken/kit#9182: the names at the top of a projected round (`run-board-wire.ts`) that a
// message's own fields stand beside (`run-board-wire-message.ts`): the machine's samples, which move
// every second, and the names a message keeps for itself. No round field may be one of those — a
// field so named fails the type check here.

type Names<T> = Readonly<Record<keyof T, true>>

// What a message says of itself: its kind, the wire's version, its count, and the launch's defaults.
type Reserved = 'launch' | 'seq' | 'type' | 'version'

const FAST_NAMES: Names<WireFast> = {
	cpu_percent: true,
	memory_percent: true,
	swap_mb_per_s: true,
	memory_pressure: true,
	usages: true,
	budget_waits: true,
	quotas: true,
	sessions: true,
}

// A round field named as a message's own fails here until it is renamed.
const has_no_reserved_name: Extract<keyof WireRound, Reserved> extends never ? true : never = true

// Whether `name`, a field at a round's top, is one of the machine's samples.
function is_fast(name: string): boolean {
	return Object.hasOwn(FAST_NAMES, name)
}

const run_board_wire_names = { has_no_reserved_name, is_fast }

export { run_board_wire_names }
export type { Reserved }
