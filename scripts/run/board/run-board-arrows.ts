// The arrow keys as a terminal sends them in either cursor mode, each read as one key of its own: demo
// mode's sound demo steps by them (`run-board-demo-keys.ts`), and a live board scrolls a section by ↑
// and ↓ (`run-board-scroll.ts`). ↑ or ↓ with a modifier (Ctrl, Alt, Shift) and Home or End are read as
// a jump to a section's top or bottom, keys apart from the arrows so no demo control reads them; ← or →
// with a modifier is read as the plain arrow.

const ARROW = { up: '↑', down: '↓', right: '→', left: '←' } as const
const JUMP = { top: '⤒', bottom: '⤓' } as const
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
// The modified arrows (`ESC [ 1 ; m A`), and Home and End in each form terminals send.
const MODIFIED: ReadonlyArray<readonly [RegExp, string]> = [
	// eslint-disable-next-line no-control-regex -- a key opens with escape
	[/\u{1B}\[1;\d+A/gu, JUMP.top],
	// eslint-disable-next-line no-control-regex -- a key opens with escape
	[/\u{1B}\[1;\d+B/gu, JUMP.bottom],
	// eslint-disable-next-line no-control-regex -- a key opens with escape
	[/\u{1B}\[1;\d+C/gu, ARROW.right],
	// eslint-disable-next-line no-control-regex -- a key opens with escape
	[/\u{1B}\[1;\d+D/gu, ARROW.left],
	// eslint-disable-next-line no-control-regex, sonarjs/no-control-regex -- Home: ESC [ H, ESC O H, ESC [ 1 ~, ESC [ 7 ~
	[/\u{1B}(?:\[(?:1;\d+)?|O)H|\u{1B}\[[17]~/gu, JUMP.top],
	// eslint-disable-next-line no-control-regex, sonarjs/no-control-regex -- End: ESC [ F, ESC O F, ESC [ 4 ~, ESC [ 8 ~
	[/\u{1B}(?:\[(?:1;\d+)?|O)F|\u{1B}\[[48]~/gu, JUMP.bottom],
]

// A chunk with each arrow and each jump read as its one key.
function arrows_read(chunk: string): string {
	let read = chunk

	for (const [pattern, key] of MODIFIED) read = read.replaceAll(pattern, () => key)
	for (const [arrow, key] of ARROWS) read = read.split(arrow).join(key)

	return read
}

const run_board_arrows = { ARROW, JUMP, arrows_read }

export { run_board_arrows }
