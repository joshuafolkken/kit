// joshuafolkken/kit#9182: the name of the browser bundle of the board's view, shared by the build that
// writes it (`scripts/build/build-board-web.ts`) and the server that reads it (`run-board-serve.ts`).
// It sits beside the built commands, `dist/commands/<BUNDLE_NAME>.js`.

const BUNDLE_NAME = 'run-board-web'
const BUNDLE_FILE = `${BUNDLE_NAME}.js`
// The served board's sound preparer, a worker script beside the bundle (`run-board-web-sound-worker.ts`).
const WORKER_NAME = 'run-board-web-sound-worker'
const WORKER_FILE = `${WORKER_NAME}.js`

const run_board_web_asset = { BUNDLE_FILE, BUNDLE_NAME, WORKER_FILE, WORKER_NAME }

export { run_board_web_asset }
