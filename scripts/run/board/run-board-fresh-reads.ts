import type { IdleSince } from './run-board-idle'
import type { Known } from './run-board-snapshot'

// What a board that has read nothing yet holds for the reads it folds forward: no lane read idle
// (`run-board-idle.ts`) and no title or label known (`run-board-snapshot.ts`). They stand apart from the
// modules that take those reads so the board's fresh state (`run-board-state.ts`) — which a browser
// starts from too (joshuafolkken/kit#9182) — imports nothing that reads the disk.

const NO_IDLE: IdleSince = new Map()
const NO_KNOWN: Known = { titles: new Map(), labels: new Map() }

const run_board_fresh_reads = { NO_IDLE, NO_KNOWN }

export { run_board_fresh_reads }
