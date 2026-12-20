// The arrow keys as a terminal sends them in either cursor mode, each read as one key of its own: demo
// mode's sound demo steps by them (`run-board-demo-keys.ts`), and a live board scrolls a section by ↑
// and ↓ (`run-board-scroll.ts`).

const ARROW = { up: '↑', down: '↓', right: '→', left: '←' } as const
const ARROWS: ReadonlyArray<readonly [string, string]> = [
	['\u{1B}[A', ARROW.up],
	['\u{1B}OA', ARROW.up],
	['\u{1B}[B', ARROW.down],
	['\u{1B}OB', ARROW.down],
	['\u{1B}[C', ARROW.right],
	['\u{1B}OC', ARROW.right],
	['\u{1B}[D', ARROW.left],
	['\u{1B}OD', ARROW.left],
]

// A chunk with each arrow read as its one key.
function arrows_read(chunk: string): string {
	let read = chunk

	for (const [arrow, key] of ARROWS) read = read.split(arrow).join(key)

	return read
}

const run_board_arrows = { ARROW, arrows_read }

export { run_board_arrows }
