// joshuafolkken/kit#9182: the `process` the board's view reads in a browser, injected into its bundle
// (`scripts/build/build-board-web.ts`). The view reads little of it: whether stdout is a terminal and a
// few colour and sound variables (`run-board-theme.ts`, `run-board-sound-option.ts`,
// `run-board-sound-latency.ts`). **The environment is empty**: a browser's board draws every colour
// and takes its switches from the page, and nothing of the server's environment is sent to a browser.

interface WebProcess {
	env: Record<string, string | undefined>
	stdout: { isTTY: boolean }
}

const process: WebProcess = { env: {}, stdout: { isTTY: true } }

export { process }
