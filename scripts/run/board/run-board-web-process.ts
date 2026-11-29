// joshuafolkken/kit#9182: the `process` the board's view reads in a browser, injected into its bundle
// (`scripts/build/build-board-web.ts`). **A placeholder**: the view reads a few environment names and
// whether stdout is a terminal (`run-board-theme.ts`, `run-board-sound-option.ts`,
// `run-board-sound-latency.ts`); the names a server may send at connect are an allow-list still to be
// drawn up, and until then the environment is empty.

interface WebProcess {
	env: Record<string, string | undefined>
	stdout: { isTTY: boolean }
}

const process: WebProcess = { env: {}, stdout: { isTTY: true } }

export { process }
