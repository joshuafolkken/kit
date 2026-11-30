import open from 'open'

// How a board on a terminal opens a link a click lands on (`run-board-mouse.ts`,
// joshuafolkken/kit#9191): in the person's browser, on this machine. It is the terminal's `open_url`
// port (`run-board-cli.ts`), apart from the click reading so a board watched elsewhere — a served
// board's view, a browser (joshuafolkken/kit#9182) — never starts a program here.

// Opens `url` in the person's browser; a failure to start one leaves the board as it was.
async function open_url(url: string): Promise<void> {
	try {
		await open(url)
	} catch {
		// No browser to start: the click does nothing, as a key no action names.
	}
}

const run_board_open_url = { open_url }

export { run_board_open_url }
