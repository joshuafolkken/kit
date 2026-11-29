import { run_board_live } from './run-board-live'

// joshuafolkken/kit#9182: the entry of the browser bundle of the board's view
// (`scripts/build/build-board-web.ts`). **A placeholder**: it only names the view, so the build measures
// the closure a browser would load; the browser-side ports — the terminal's writes, size and keys, the
// page's store, buttons and sounds, the rounds off the socket — are not written yet, and wait on that
// closure being cut from the modules that need Node.

const BOARD_GLOBAL = 'josh_run_board'

Reflect.set(globalThis, BOARD_GLOBAL, run_board_live)
