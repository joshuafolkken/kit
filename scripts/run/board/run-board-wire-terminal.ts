import { home_tilde } from '#scripts/lib/home-tilde'
import { run_board_live } from './run-board-live'
import type { BoardPorts } from './run-board-state'
import type { Theme } from './run-board-theme-defs'
import { run_board_wire_relay } from './run-board-wire-relay'

// joshuafolkken/kit#9182: the live board on a terminal, drawn from its rounds as a browser draws them —
// projected and reassembled in this process (`run-board-wire-relay.ts` → `relayed`), its paths masked
// as the board masks one.

async function watch(
	board: BoardPorts,
	theme: Theme | undefined,
	failed?: (cause: unknown) => void,
): Promise<void> {
	const gather = run_board_wire_relay.relayed(board.gather, home_tilde.mask)

	await run_board_live.watch({ ...board, gather }, theme, failed)
}

const run_board_wire_terminal = { watch }

export { run_board_wire_terminal }
