import { home_tilde } from '#scripts/lib/home-tilde'
import type { BoardPorts } from '#scripts/run/board/run-board-state'
import { run_board_wire_relay } from './run-board-wire-relay'

// joshuafolkken/kit#9182: the live board on a terminal draws its rounds as a browser draws them —
// projected and reassembled (`run-board-wire-relay.ts` → `relayed`), its paths masked as the board
// masks one. joshuafolkken/kit#9216: the terminal's worker draws its base over the rounds put through
// it (`run-board-tick-worker.ts`).

function relayed(gather: BoardPorts['gather']): BoardPorts['gather'] {
	return run_board_wire_relay.relayed(gather, home_tilde.mask)
}

const run_board_wire_terminal = { relayed }

export { run_board_wire_terminal }
