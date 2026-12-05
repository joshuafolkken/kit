// joshuafolkken/kit#9182: the `process` the board's view reads in a browser, injected into its bundle
// (`scripts/build/build-board-web.ts`). The view reads little of it: whether stdout is a terminal and a
// few colour and sound variables (`run-board-theme.ts`, `run-board-sound-option.ts`,
// `run-board-sound-latency.ts`). **The environment holds only what the page hands over**: a browser's
// board draws every colour and takes its switches from the page; the server's page sets on the window,
// before this bundle runs, the few settings every client of it shares (`run-board-serve-page.ts` →
// `PAGE_ENV`), and nothing else of the server's environment reaches a browser.

interface WebProcess {
	env: Record<string, string | undefined>
	stdout: { isTTY: boolean }
}

// The window's name for what the page hands over: a page global, not an environment variable.
const PAGE_ENV = 'josh_board_page_env'

// The settings the page handed over, each a string; none where it handed none.
function page_environment(): Record<string, string> {
	const handed: unknown = Reflect.get(globalThis, PAGE_ENV)

	if (typeof handed !== 'object' || handed === null) return {}

	return Object.fromEntries(
		Object.entries(handed).filter(
			(entry): entry is [string, string] => typeof entry[1] === 'string',
		),
	)
}

const process: WebProcess = { env: page_environment(), stdout: { isTTY: true } }

const run_board_web_process = { PAGE_ENV }

export { process, run_board_web_process }
