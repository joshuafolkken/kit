import type { Terminal } from '@xterm/headless'
import type { TerminalSize } from './run-board-fit'
import type { Mirror, Snapshot } from './run-board-serve-hub'

// joshuafolkken/kit#9182: the served board's screen as it stands, kept in a terminal emulator that
// takes every write, so a browser that connects mid-run is sent the whole screen and not only the
// cells that change after it (`run-board-serve-hub.ts`).
//
// Both packages are loaded when a board is served, never by a board on the terminal.

// A full reset leads the snapshot, so a terminal in any state draws it. The serializer keeps no cursor
// visibility, and the board's screen never shows the cursor.
const RESET = '\u{1B}c'
const CURSOR_HIDE = '\u{1B}[?25l'

// Runs `act` once the emulator has parsed every write so far: it parses them in turn off the caller's
// path, so a resize and a snapshot each land between the same writes as they do in a browser.
async function in_turn<Result>(terminal: Terminal, act: () => Result): Promise<Result> {
	return await new Promise<Result>((resolve) => {
		terminal.write('', () => {
			resolve(act())
		})
	})
}

// The packages are CommonJS: Node answers a dynamic import of one with its exports under `default`,
// tsx — which runs the source — with the exports themselves.
function exports_of<Exports extends object>(loaded: Exports & { default?: Exports }): Exports {
	return loaded.default ?? loaded
}

async function emulator_of(size: TerminalSize): Promise<Terminal> {
	const { Terminal: TERMINAL } = exports_of(await import('@xterm/headless'))

	return new TERMINAL({
		cols: size.columns,
		rows: size.rows,
		scrollback: 0,
		allowProposedApi: true,
	})
}

async function mirror_of(size: TerminalSize): Promise<Mirror> {
	const terminal = await emulator_of(size)
	const { SerializeAddon: SERIALIZE_ADDON } = exports_of(await import('@xterm/addon-serialize'))
	const serializer = new SERIALIZE_ADDON()

	terminal.loadAddon(serializer)

	return {
		write: (bytes) => {
			terminal.write(bytes)
		},
		resize: (next) => {
			void in_turn(terminal, () => {
				terminal.resize(next.columns, next.rows)
			})
		},
		snapshot: async () =>
			await in_turn<Snapshot>(terminal, () => ({
				size: { rows: terminal.rows, columns: terminal.cols },
				bytes: `${RESET}${serializer.serialize()}${CURSOR_HIDE}`,
			})),
	}
}

const run_board_serve_mirror = { mirror_of }

export { run_board_serve_mirror }
