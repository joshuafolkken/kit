import { run_board_sound_prepare_book, type Link } from './run-board-sound-prepare-book'

// How the board hears its sound preparer's thread, with nothing of Node's, so a Node thread
// (`run-board-sound-prepare-thread.ts`) and a browser's worker (`run-board-web-sound-prepare.ts`) are
// heard alike by the board's book (`run-board-sound-prepare-book.ts`).

// The thread's events the board listens to; a browser's worker has no `exit`.
interface Listened {
	on: (event: 'message' | 'error' | 'exit', listener: (value: unknown) => void) => unknown
}

// A thread's beat while its modules still load (`run-board-sound-prepare-load.ts`): heard as from a
// live thread, not as one that ran.
function is_loading(value: unknown): boolean {
	return typeof value === 'object' && value !== null && 'loading' in value
}

function nothing(): void {
	// a message the board's book alone takes
}

// `worker`'s events heard by the board's book as `link`'s, each message seen by `noted` first. A
// thread that never ran — an uncaught error or an end before its first message, which it posts once its
// modules are loaded (a module not installed yet after a pull, a browser's worker script that does not
// load) — is dropped for good, so the board renders on its own thread as a board with no preparer. A
// thread that ran — its first message heard — and then errors or ends fails only what it still held,
// and the next ask starts another. Only an ask starts one, and a showing asks once (its failed entry
// leaves it silent until it is shown again), so a thread that errors on every start costs one start per
// showing. A production that fails on a running thread is its `fail` message: that entry alone fails.
function listened(worker: Listened, link: Link, noted: (value: unknown) => void = nothing): void {
	const book = run_board_sound_prepare_book
	const state = { has_run: false }

	function ended(): void {
		if (state.has_run) book.gone(link)
		else book.dropped(link)
	}

	worker.on('message', (value) => {
		state.has_run ||= !is_loading(value)
		noted(value)
		book.heard(link, value)
	})
	worker.on('error', ended)
	worker.on('exit', ended)
}

const run_board_sound_prepare_listen = { listened }

export { run_board_sound_prepare_listen, type Listened }
